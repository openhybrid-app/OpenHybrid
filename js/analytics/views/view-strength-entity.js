// @ts-check
// Exercise and muscle drilldowns. Both retain links to the exact workouts that
// underpin the aggregate so a trend is never a dead-end number.

import { plural } from '../../util.js';
import { resolveExercise } from '../../exercises/catalog.js';
import { isFavourite } from '../../exercises/favourites.js';
import { buildExerciseDetailModel } from '../exercise-detail.js';
import { SET_MODE, formatDistance, formatDuration } from '../../set-utils.js';
import { buildWeeklyStrengthVolumeDetail } from '../strength-volume-detail.js';
import { comparePeriodValues } from '../period-comparison.js';
import { VOLUME_LANDMARKS, zoneLabel, classifyVolume } from '../calculations/volume-landmarks.js';
import { esc } from './screen-kit.js';
import { buildVolumeGuideModel, musclePriorityLabel, muscleVolumeCorridor } from '../volume-guide.js';
import { resolveProgramForState, showToast } from '../../state.js';
import { formatDayMonthShort, formatWeekRange } from '../../dates.js';
import { interactiveChartHTML, initInteractiveCharts } from '../charts/interactive-chart.js';
import { shareExerciseProgress } from '../share-card.js';

const recordDateText = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? formatDayMonthShort(String(value)) : String(value || ''));

/** The exercise leaf uses the Progress 2.0 vocabulary; legacy ids stay accepted. */
export const EXERCISE_RANGES = Object.freeze(['7d', '30d', '3m', '1y', 'all']);
const EXERCISE_RANGE_LABELS = Object.freeze({ '7d': '7D', '30d': '30D', '3m': '3M', '1y': '1Y', all: 'All' });
const LEGACY_RANGE_ALIASES = Object.freeze({ '4w': '30d', '12w': '3m', '6m': '3m' });

/** @type {'7d'|'30d'|'3m'|'1y'|'all'} */
let _exerciseRange = '3m';
/** @type {{ startISO: string, endISO: string }|null} */
let _exerciseCustomRange = null;
/** The chart metric chosen on the drilldown, or 'auto' for the shape default. */
let _exerciseMetric = 'auto';
export const EXERCISE_METRICS = Object.freeze(['e1rm', 'weight', 'volume', 'reps', 'time', 'distance']);

/**
 * The exercise drilldown's window follows the Progress range the athlete
 * entered with, so "is this working this year?" opens on a year instead of
 * silently resetting. Custom windows map to the explicit custom window.
 * @param {string|{id?: string, startISO?: string, endISO?: string}|null|undefined} range
 * @returns {'7d'|'30d'|'3m'|'1y'|'all'|'custom'|null}
 */
export function exerciseRangeForProgress(range) {
  const id = range && typeof range === 'object' ? range.id : range;
  if (id === '7d') return '7d';
  if (id === '30d' || id === '4w') return '30d';
  if (id === '3m' || id === '12w' || id === '6m') return '3m';
  if (id === '1y') return '1y';
  if (id === 'all') return 'all';
  if (id === 'custom' && range && typeof range === 'object' && range.startISO && range.endISO) return 'custom';
  return null;
}

/** @param {string} id */
export function setExerciseRange(id) {
  const mapped = LEGACY_RANGE_ALIASES[id] || id;
  if (EXERCISE_RANGES.includes(mapped)) {
    _exerciseRange = /** @type {any} */ (mapped);
    _exerciseCustomRange = null;
  }
}

/**
 * Apply the hub's range (including a custom window) when opening a lift.
 * Unknown selectors leave the leaf's own choice alone.
 * @param {any} selection
 */
export function applyExerciseProgressRange(selection) {
  const mapped = exerciseRangeForProgress(selection);
  if (!mapped) return;
  _exerciseRange = /** @type {any} */ (mapped === 'custom' ? '30d' : mapped);
  _exerciseCustomRange = mapped === 'custom'
    ? { startISO: String(selection.startISO), endISO: String(selection.endISO) }
    : null;
}

/** Choose the chart metric on the exercise drilldown ('auto' = shape default). */
export function setExerciseMetric(id) {
  _exerciseMetric = id === 'auto' || EXERCISE_METRICS.includes(String(id)) ? String(id) : 'auto';
}

function fmtCredits(value) { return `${Math.round(value).toLocaleString()} credits`; }
const muscleName = (id) => String(id || '').replace(/_/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
function fmtNumber(value) {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}
const fmtDate = (iso) => {
  if (!iso) return 'Date unavailable';
  const parsed = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return 'Date unavailable';
  return parsed.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};
function fmtVolume(value, unit) {
  const number = Number(value) || 0;
  const label = unit === 'lbs' ? 'lbs' : 'kg';
  if (!(number > 0)) return `0 ${unit === 'lbs' ? 'lb' : label}`;
  return `${Math.round(number).toLocaleString('en-AU')} ${label}`;
}

function chartValueLabel(model, value) {
  if (model.chart.kind === 'time') return formatDuration(value);
  if (model.chart.kind === 'distance') return `${formatDistance(value)}m`;
  if (model.chart.unit === 'reps') return `${Math.round(value)} ${plural(Math.round(value), 'rep')}`;
  return `${fmtNumber(value)} ${model.chart.unit}`;
}

function chartTitleFor(model) {
  return model.chart.kind === 'time' ? 'Hold time'
    : model.chart.kind === 'distance' ? 'Carry distance'
      : model.chart.kind === 'e1rm' ? 'Estimated 1RM'
        : model.chart.kind === 'volume' ? 'Session volume'
          : model.chart.kind === 'reps' ? 'Total reps' : 'Top load';
}

function arrowIcon() {
  return `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M6 12h11M13 7l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function starIcon(on) {
  return `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
}

/** Hero stat strip (kept as four semantic facts, styled as a divider strip). */
function exerciseStatCards(model) {
  const unit = model.unit;
  if (model.shape === SET_MODE.TIME) {
    return [
      ['Sessions', String(model.totals.sessions)],
      ['Best hold', model.bestText],
      ['Total hold time', formatDuration(model.totals.holdSeconds)],
      ['Working sets', String(model.totals.sets)],
    ];
  }
  if (model.shape === SET_MODE.DISTANCE) {
    return [
      ['Sessions', String(model.totals.sessions)],
      ['Best carry', model.bestText],
      ['Total distance', `${formatDistance(model.totals.distanceM)}m`],
      ['Working sets', String(model.totals.sets)],
    ];
  }
  return [
    ['Sessions', String(model.totals.sessions)],
    ['Best set', model.bestText],
    ['Total volume', model.totals.volume > 0 ? fmtVolume(model.totals.volume, unit) : '—'],
    ['Total reps', String(model.totals.reps)],
  ];
}

function exerciseChartHTML(model, metricBar) {
  const points = model.series || [];
  if (!points.length) return '';
  const title = chartTitleFor(model);
  const previousValues = points.map(() => (model.previousBest != null && model.previousBest > 0 ? model.previousBest : 0));
  const hasPrevious = previousValues.some((value) => value > 0);
  const chartPoints = points.map((point, index) => {
    const previousPoint = index > 0 ? points[index - 1] : null;
    const delta = previousPoint && previousPoint.value > 0
      ? Math.round(((point.value - previousPoint.value) / previousPoint.value) * 100) : null;
    return {
      label: point.dateLabel || point.date,
      fullLabel: point.dateLabel || point.date,
      value: point.value,
      valueText: chartValueLabel(model, point.value),
      previousText: previousPoint ? `Previous session: ${chartValueLabel(model, previousPoint.value)}` : '',
      deltaText: delta != null ? `${delta > 0 ? '+' : ''}${delta}% vs previous session` : '',
      pr: point.isPr ? 'Estimated PR' : '',
      action: point.activityId
        ? { action: 'open-activity-detail', activityId: point.activityId, label: 'Open this session' }
        : null,
    };
  });
  const last = points[points.length - 1];
  const chart = interactiveChartHTML({
    width: 360,
    height: 232,
    padding: { top: 32, right: 14, bottom: 32, left: 48 },
    zeroBaseline: model.chart.kind !== 'e1rm',
    values: points.map((point) => point.value),
    previousValues: hasPrevious ? previousValues : [],
    points: chartPoints,
    yFormat: (value) => {
      if (model.chart.kind === 'time') return formatDuration(value);
      if (model.chart.kind === 'distance') return `${Math.round(value)}m`;
      if (model.chart.unit === 'reps') return String(Math.round(value));
      return fmtNumber(Math.round(value * 10) / 10);
    },
    title,
    ariaLabel: `${title} across ${points.length} session${points.length === 1 ? '' : 's'}`,
    hideTitle: true,
    showExpand: true,
    gradientId: 'anExGradient',
    areaClass: 'an-ex-chart__area',
    areaStyle: 'fill:url(#anExGradient)',
    lineClass: 'an-ex-chart__line',
    previousClass: 'an-ex-chart__previous',
    dotClass: 'an-ex-chart__dot',
    activeDotClass: 'an-ex-chart__dot',
    markerClass: 'an-ex-chart__pr-dot',
    markerShape: 'diamond',
    pointAttr: 'data-exercise-point',
    chartClass: 'an-ex-chart-shell',
    svgClass: 'an-ex-chart',
    dataSummary: 'Show chart data',
    dataColumns: ['Session', title],
    dataRows: points.map((point) => [point.dateLabel || point.date, chartValueLabel(model, point.value)]),
    initialIndex: points.length - 1,
    hint: 'Tap or drag across a session to inspect a value.',
    keyboardHint: '← → keys move the selection. Enter or Space opens the selected session.',
  });
  return `<section class="an-volume-panel an-ex-chart-panel">
    <div class="an-volume-panel__head">
      <h3>${esc(title)}</h3>
      <span class="an-ex-chart__latest">${esc(chartValueLabel(model, last.value))}</span>
    </div>
    <p class="an-ex-chart__caption">${esc(`${last.dateLabel} · ${points.length} session${points.length === 1 ? '' : 's'} in range`)}${hasPrevious && model.previousRange
      ? ` · dashed line · previous period best ${esc(chartValueLabel(model, model.previousBest))}` : ''}</p>
    ${metricBar}
    ${chart}
  </section>`;
}

/** Performance read: factual coaching context from the canonical model. */
function performanceReadHTML(model) {
  const bullets = [];
  if (model.rangeBest && model.rangeBestValue != null) {
    bullets.push({
      k: 'Best in range',
      v: `${chartValueLabel(model, model.rangeBestValue)} on ${model.rangeBest.dateLabel}`,
    });
  }
  if (model.rate) {
    bullets.push({ k: 'Trend', v: `${model.rate.text} across ${model.rate.weeks} week${model.rate.weeks === 1 ? '' : 's'} in range` });
  } else if (model.change) {
    bullets.push({ k: 'Latest change', v: model.change.text });
  }
  if (model.comparison) {
    const pct = model.comparison.percentageChange;
    bullets.push({
      k: 'Vs previous period',
      v: pct != null
        ? `${pct > 0 ? '+' : ''}${pct}% best in range vs previous period best`
        : (model.comparison.message || 'Not enough previous data to compare'),
    });
  } else if (model.previousRange) {
    bullets.push({ k: 'Vs previous period', v: 'No comparable sessions in the previous period' });
  }
  bullets.push({
    k: 'Consistency',
    v: `${model.totals.sessions} session${model.totals.sessions === 1 ? '' : 's'} · ${model.totals.sets} working set${model.totals.sets === 1 ? '' : 's'}${model.prCount ? ` · ${model.prCount} estimated PR${model.prCount === 1 ? '' : 's'}` : ''}`,
  });
  return `<section class="an-volume-panel ex-read" aria-label="Performance read">
    <div class="an-volume-panel__head"><h3>Performance read</h3><span>Coaching context</span></div>
    <ul class="ex-read__list">${bullets.map((bullet) => `<li><span>${esc(bullet.k)}</span><strong>${esc(bullet.v)}</strong></li>`).join('')}</ul>
    ${model.prCount ? `<p class="ex-read__pr">Estimated PR in range · direct set records are listed below and open the exact workout.</p>` : ''}
  </section>`;
}

function setRecordsHTML(model) {
  const records = model.setRecords;
  if (!records?.hasData) return '';
  /** @type {Array<{ value: string, date: string, note: string, activityId?: string }>} */
  const rows = [];
  if (records.shape === 'time' && records.bestTimeSec) {
    rows.push({
      value: formatDuration(records.bestTimeSec.seconds),
      date: records.bestTimeSec.date,
      note: 'longest hold',
      activityId: records.bestTimeSec.activityId,
    });
  } else if (records.shape === 'distance' && records.bestDistanceM) {
    rows.push({
      value: `${formatDistance(records.bestDistanceM.metres)}m`,
      date: records.bestDistanceM.date,
      note: 'longest carry',
      activityId: records.bestDistanceM.activityId,
    });
  } else {
    if (records.bestRepsInSet) {
      rows.push({
        value: `${records.bestRepsInSet.reps} ${plural(records.bestRepsInSet.reps, 'rep')}`,
        date: records.bestRepsInSet.date,
        note: 'most reps in a set',
        activityId: records.bestRepsInSet.activityId,
      });
    }
    for (const record of records.repTargets || []) {
      rows.push({
        value: `${record.weight} ${model.unit}`,
        date: record.date,
        note: `${record.reps} reps · target ${record.target}`,
        activityId: record.activityId,
      });
    }
  }
  if (!rows.length) return '';
  return `<section class="an-volume-panel" aria-label="Direct set records">
    <div class="an-volume-panel__head"><h3>Direct set records</h3><span>Measured · heaviest working set at or above each rep target</span></div>
    <div class="an-evidence-list">${rows.map((row) => {
      const inner = `
        <span class="an-evidence-row__date">${esc(recordDateText(row.date))}</span>
        <span class="an-evidence-row__body">
          <span class="an-evidence-row__title">${esc(String(row.value))}</span>
          <span class="an-evidence-row__meta">${esc(String(row.note))}</span>
        </span>`;
      return row.activityId
        ? `<button type="button" class="an-evidence-row" data-action="open-activity-detail" data-activity-id="${esc(row.activityId)}" aria-label="${esc(`${row.value} on ${recordDateText(row.date)} — open the workout`)}">${inner}<span class="an-evidence-row__arrow" aria-hidden="true">›</span></button>`
        : `<div class="an-evidence-row">${inner}</div>`;
    }).join('')}</div>
    <p class="text-sm text-muted" style="margin:8px 0 0">Directly achieved — not an estimate. Warm-up sets never count.</p>
  </section>`;
}

/**
 * @param {any} state
 * @param {{
 *   id?: string,
 *   name?: string,
 *   setupId?: string|null,
 *   cohort?: string,
 *   conventionLabel?: string,
 *   recordDate?: string,
 *   historicalRecord?: boolean,
 * }} entity
 */
export function renderExerciseDetail(state, entity = {}) {
  const root = document.getElementById('strengthEntityDetail');
  if (!root) return;
  const canonical = resolveExercise(entity.id || entity.name || '');
  const name = canonical?.name || entity.name || String(entity.id || '').replace(/^custom:/, '') || 'Exercise';
  const model = buildExerciseDetailModel(state, name, {
    range: _exerciseCustomRange ? 'custom' : _exerciseRange,
    startISO: _exerciseCustomRange?.startISO,
    endISO: _exerciseCustomRange?.endISO,
    metric: _exerciseMetric,
    setupId: entity.setupId,
    cohort: entity.cohort,
    conventionLabel: entity.conventionLabel,
  });
  const pinned = isFavourite(state, name);
  const rangeButton = (id) => `<button type="button" class="an-segment__button ${!_exerciseCustomRange && _exerciseRange === id ? 'is-active' : ''}" data-exercise-range="${id}" aria-pressed="${!_exerciseCustomRange && _exerciseRange === id}">${EXERCISE_RANGE_LABELS[id] || id}</button>`;
  const METRIC_LABEL = { e1rm: 'e1RM', weight: 'Top load', volume: 'Volume', reps: 'Reps', time: 'Time', distance: 'Distance' };
  const metricBar = model.hasData && model.chart.available.length > 1
    ? `<nav class="an-segment an-segment--four ex-metrics" aria-label="Chart metric">${model.chart.available.map((id) => `<button type="button" class="an-segment__button ${model.chart.kind === id ? 'is-active' : ''}" data-exercise-metric="${id}" aria-pressed="${model.chart.kind === id}">${esc(METRIC_LABEL[id] || id)}</button>`).join('')}</nav>`
    : '';
  const comparisonTone = model.change?.direction === 'up' ? 'is-up' : model.change?.direction === 'down' ? 'is-down' : '';
  const cards = model.hasData ? exerciseStatCards(model) : [];
  const customLabel = _exerciseCustomRange
    ? formatWeekRange(_exerciseCustomRange.startISO, _exerciseCustomRange.endISO) || 'Custom range'
    : '';
  const header = `<header class="an-detail-head ex-head">
    <div><span class="an-detail-kicker">Exercise analytics</span><h2>${esc(name)}</h2></div>
    <div class="ex-head__actions">
      <button type="button" class="ex-pin${pinned ? ' is-pinned' : ''}" data-action="progress-pin-exercise"
        data-pin-exercise="${esc(name)}" aria-pressed="${pinned ? 'true' : 'false'}"
        aria-label="${esc(`${pinned ? 'Remove' : 'Pin'} ${name} ${pinned ? 'from' : 'to'} Progress`)}">
        ${starIcon(pinned)}<span>${pinned ? 'Pinned' : 'Pin to Progress'}</span>
      </button>
      <button type="button" class="ex-share" data-action="share-exercise-progress"
        data-exercise-share="${esc(name)}" aria-label="${esc(`Share a ${name} progress chart`)}">
        <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" focusable="false"><path d="M12 15V4M8 8l4-4 4 4M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <span>Share chart</span>
      </button>
    </div>
  </header>`;
  const setupLabelText = model.setupContext?.label || model.setupContext?.displayLabel || 'No setup';
  const archivedText = model.setupContext?.archived ? ' (archived)' : '';
  const setupContextLine = model.historicalRecord && model.recordContextDiffers
    ? `<p class="ex-setup-context"><b>Record context · ${esc(setupLabelText)}${esc(archivedText)}${model.cohortLabel ? ` · ${esc(model.cohortLabel)}` : ''}</b><span>Showing this record’s own equipment setup and calculation convention. Your active setup was not changed.</span></p>`
    : model.setupContext?.configured
      ? `<p class="ex-setup-context"><b>Setup · ${esc(model.setupContext.label || 'No setup')}</b><span>Only matching setup sessions are compared; mixed-setup sessions are excluded.</span></p>`
      : '';
  const rangeNav = `<nav class="an-segment an-segment--five ex-range" aria-label="Exercise history range">${EXERCISE_RANGES.map(rangeButton).join('')}</nav>
    ${_exerciseCustomRange ? `<p class="ex-custom-range">Custom · ${esc(customLabel)}</p>` : ''}
    ${setupContextLine}`;

  const body = !model.hasData ? `
    <div class="an-empty-state ex-empty">
      <strong>No completed history in this range</strong>
      <span>Try a wider range or complete a working set for this exercise.</span>
      ${model.outsideRange ? `<p class="ex-empty__context">Last session ${esc(model.outsideRange.latest.dateLabel)} · ${esc(model.outsideRange.latest.top.text)}${model.bestText && model.bestText !== '—' ? ` · all-time best ${esc(model.bestText)}` : ''}</p>` : ''}
    </div>` : `
    <article class="an-ex-hero">
      <div class="an-ex-hero__top">
        <span class="an-ex-hero__k">Latest session · ${esc(model.latest.dateLabel)}</span>
        ${model.latest.isPr ? '<span class="an-ex-hero__pr">Estimated PR</span>' : ''}
      </div>
      <strong class="an-ex-hero__v">${esc(model.latest.top.text)}</strong>
      <span class="an-ex-hero__sub">${model.change ? `<b class="${comparisonTone}">${esc(model.change.text)}</b>` : 'First session in this range'} · ${model.latest.sets} working set${model.latest.sets === 1 ? '' : 's'}</span>
      ${model.comparison ? `<p class="ex-hero-compare"><span>${model.comparison.percentageChange != null
        ? `${model.comparison.percentageChange > 0 ? '+' : ''}${model.comparison.percentageChange}% vs previous period`
        : esc(model.comparison.message || 'No previous-period comparison')}</span><small>best ${esc(chartValueLabel(model, model.rangeBestValue ?? model.best?.e1rm ?? 0))} in this range</small></p>` : ''}
      ${model.relative ? `<p class="an-ex-relative">Relative strength <b>${model.relative.ratio.toFixed(2)}× bodyweight</b> <small>(est. · ${model.relative.weight} ${esc(model.unit)} on ${esc(formatDayMonthShort(model.relative.date))})</small></p>` : ''}
    </article>
    <section class="an-volume-summary an-ex-summary" aria-label="Exercise summary">
      ${cards.map(([label, value]) => `<article><span>${esc(label)}</span><strong>${esc(value)}</strong></article>`).join('')}
    </section>
    ${exerciseChartHTML(model, metricBar)}
    ${performanceReadHTML(model)}
    ${setRecordsHTML(model)}
    <section class="an-volume-panel ex-history">
      <div class="an-volume-panel__head"><h3>Session history</h3><span>Tap a session for exact evidence</span></div>
      <div class="an-evidence-list">${model.sessions.map((row) => `<button class="an-evidence-row" data-action="open-activity-detail" data-activity-id="${esc(row.activityId)}">
        <span class="an-evidence-row__date">${esc(row.dateLabel)}</span>
        <span class="an-evidence-row__body">
          <span class="an-evidence-row__title">${esc(row.top.text)}${row.isPr ? ' <span class="an-ex-pr">PR</span>' : ''}</span>
          <span class="an-evidence-row__meta">${row.sets} set${row.sets === 1 ? '' : 's'}${row.shape === SET_MODE.REPS ? ` · ${row.reps} reps${row.volume ? ` · ${fmtVolume(row.volume, model.unit)}` : ''}${row.e1rm ? ` · ${row.e1rm} ${model.unit} e1RM` : ''}` : row.shape === SET_MODE.TIME ? ` · ${formatDuration(row.holdSeconds)} total` : ` · ${formatDistance(row.distanceM)}m total`}</span>
        </span>
        <span class="an-evidence-row__arrow" aria-hidden="true">›</span>
      </button>`).join('')}</div>
    </section>
    <details class="an-method"><summary>How is this calculated?</summary><p>History follows this exercise across programs and merges only explicit catalogue aliases. When setups are configured, the page compares only the active equipment setup bucket; legacy unstamped sets stay separate from stamped setups and mixed-setup sessions are excluded, matching the logger and progression history. The row follows the latest calculation convention, so legacy rows and frozen loading snapshots are never merged into one improvement claim. A rep set reports its best estimated 1RM when eligible, a hold its longest time and a carry its longest distance. PRs compare against every earlier session in that comparable bucket; the chart is limited to the selected range. Volume is weight × reps for completed working sets, never invented for holds or carries. Previous-period comparison uses the immediately preceding equal-length window.</p></details>`;

  root.innerHTML = `${header}${rangeNav}${body}`;
  initInteractiveCharts(root);

  root.querySelectorAll('[data-exercise-range]').forEach(button => button.addEventListener('click', () => {
    setExerciseRange(button.getAttribute('data-exercise-range') || '3m');
    renderExerciseDetail(state, entity);
  }));
  root.querySelectorAll('[data-exercise-metric]').forEach(button => button.addEventListener('click', () => {
    setExerciseMetric(button.getAttribute('data-exercise-metric') || 'auto');
    renderExerciseDetail(state, entity);
  }));
  const shareButton = root.querySelector('[data-exercise-share]');
  if (shareButton) {
    shareButton.addEventListener('click', async () => {
      if (!model.hasData) {
        showToast('No sessions in this range to share', true);
        return;
      }
      const rangeLabel = model.rangeWindow?.startISO
        ? formatWeekRange(model.rangeWindow.startISO, model.rangeWindow.endISO) || 'Selected range'
        : 'All time';
      const setupLabel = model.setupContext?.configured ? (model.setupContext.label || model.setupContext.displayLabel || 'No setup') : '';
      try {
        await shareExerciseProgress(model, { name, rangeLabel, setupLabel, toast: showToast });
      } catch {
        showToast('Sharing unavailable on this device', true);
      }
    });
  }
}

/** @param {any} state @param {{id?:string,name?:string}} entity @param {string} weekStart */
export function renderMuscleDetail(state, entity = {}, weekStart) {
  const root = document.getElementById('strengthEntityDetail');
  if (!root) return;
  const id = entity.id || '';
  const name = entity.name || muscleName(id);
  const model = buildWeeklyStrengthVolumeDetail(state, { weekStart });
  const current = model.muscles.find(item => item.id === id) || { directSets: 0, indirectSets: 0, totalSetCredits: 0, exerciseIds: [], exerciseCredits: [], workoutIds: [] };
  const previousMuscle = model.comparisonPeriod.muscles.find(item => item.id === id);
  const comparison = comparePeriodValues({ currentValue: current.totalSetCredits, previousValue: previousMuscle?.totalSetCredits ?? null, isCurrentWeek: model.isCurrentWeek });
  const landmarks = VOLUME_LANDMARKS[id];
  const zone = landmarks ? classifyVolume(current.totalSetCredits, landmarks) : 'no_data';
  const activeProgram = resolveProgramForState(state, state?.activeProgramId);
  const guide = buildVolumeGuideModel(state, { weekStart, program: activeProgram });
  const guideRow = guide.muscles.find(item => item.id === id);
  const corridor = muscleVolumeCorridor(state, id, { weekStart, program: activeProgram });
  const series = corridor.points;
  const max = Math.max(1, corridor.planned, corridor.reference?.max || 0, ...series.map(item => item.value));
  const referenceBottom = corridor.reference ? corridor.reference.min / max * 100 : 0;
  const referenceHeight = corridor.reference ? Math.max(0, corridor.reference.max - corridor.reference.min) / max * 100 : 0;
  const workouts = model.workouts.filter(workout => current.workoutIds.includes(workout.id));
  const contributingExercises = current.exerciseCredits || [];

  root.innerHTML = `<header class="an-detail-head"><div><span class="an-detail-kicker">Muscle analytics</span><h2>${esc(name)}</h2></div><span class="an-period-status ${model.isCurrentWeek ? 'is-live' : ''}">${model.status}</span></header>
    <p class="an-detail-period">${formatWeekRange(model.weekStart, model.weekEnd) || 'Date unavailable'}</p>
    <section class="an-volume-summary" aria-label="Estimated muscle-set summary">
      <article><span>Total set credits</span><strong>${current.totalSetCredits.toFixed(1)}</strong></article>
      <article><span>Direct sets</span><strong>${current.directSets.toFixed(1)}</strong></article>
      <article><span>Indirect sets</span><strong>${current.indirectSets.toFixed(1)}</strong></article>
      <article><span>Priority</span><strong>${musclePriorityLabel(guideRow?.priority || 'track')}</strong></article>
    </section>
    <article class="an-volume-compare"><div><span class="an-volume-compare__label">Period comparison</span><strong class="an-volume-compare__value">${comparison.isComparable ? `${comparison.percentageChange > 0 ? '+' : ''}${comparison.percentageChange}%` : esc(comparison.message || 'No comparison')}</strong><span class="an-volume-compare__meta">${esc(comparison.comparisonLabel)}</span></div><div class="an-volume-compare__periods"><span>${current.totalSetCredits.toFixed(1)} selected</span><span>${comparison.previousTotal == null ? '—' : comparison.previousTotal.toFixed(1)} prior</span></div></article>
    <section class="an-volume-panel"><div class="an-volume-panel__head"><h3>8-week volume corridor</h3><span>${guideRow?.status || zoneLabel(zone)}</span></div><div class="an-volume-corridor" style="--corridor-bottom:${referenceBottom}%;--corridor-height:${referenceHeight}%"><div class="an-volume-corridor__band"></div><div class="an-volume-corridor__bars">${series.map((item, index) => `<div class="an-volume-corridor__week"><span class="an-volume-corridor__logged" style="height:${Math.max(2, item.value / max * 100)}%"></span>${index === series.length - 1 && corridor.planned > 0 ? `<span class="an-volume-corridor__planned" style="height:${corridor.planned / max * 100}%"></span>` : ''}<small>${item.value ? item.value.toFixed(item.value % 1 ? 1 : 0) : '0'}</small></div>`).join('')}</div></div><div class="an-volume-corridor-legend"><span>Solid · logged</span>${corridor.reference ? `<span>Shaded · ${esc(corridor.reference.label.toLowerCase())}</span>` : ''}${corridor.planned ? `<span>Outline · ${fmtCredits(corridor.planned)}</span>` : ''}</div></section>
    <section class="an-volume-panel"><div class="an-volume-panel__head"><h3>Contributors</h3><span>${contributingExercises.length} exercises</span></div>${contributingExercises.length ? contributingExercises.map(item => `<div class="an-metric-row"><span class="an-metric-label">${esc(item.name)}<small>${item.directSets.toFixed(1)} direct · ${item.indirectSets.toFixed(1)} indirect</small></span><span class="an-metric-value">${item.totalSetCredits.toFixed(1)} credits</span></div>`).join('') : '<div class="an-empty-inline">No mapped exercises contributed in this period.</div>'}</section>
    <section class="an-volume-panel"><div class="an-volume-panel__head"><h3>Contributing workouts</h3><span>Exact evidence</span></div><div class="an-evidence-list">${workouts.length ? workouts.map(workout => `<button class="an-evidence-row" data-action="open-activity-detail" data-activity-id="${esc(workout.id)}"><span class="an-evidence-row__date">${esc(fmtDate(workout.date))}</span><span class="an-evidence-row__body"><span class="an-evidence-row__title">${esc(workout.title)}</span><span class="an-evidence-row__meta">${workout.workingSets} total workout ${plural(workout.workingSets, 'set')}</span></span><span class="an-evidence-row__arrow">›</span></button>`).join('') : '<div class="an-empty-inline">No contributing workouts in this period.</div>'}</div></section>
    <details class="an-method"><summary>How are muscle sets estimated?</summary><p>Each completed working set gives 1.0 credit to the exercise’s main muscle and 0.5 or 0.25 to meaningful supporting muscles. Historical results use the current exercise catalogue, so a later classification update can change the retrospective breakdown.</p>${corridor.reference ? `<p>${esc(corridor.reference.label)} for ${esc(name)}: ${corridor.reference.min}–${corridor.reference.max} credits. This is descriptive planning guidance, not your biological minimum, recovery limit, readiness score or medical advice.</p>` : '<p>Track only records exposure without judging it against a target.</p>'}</details>`;
}
