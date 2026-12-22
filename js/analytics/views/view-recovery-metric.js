// @ts-check
// =============================================================================
// RECOVERY METRIC DETAIL VIEW (analytics/views/view-recovery-metric.js)
//
// Momentum-led metric detail: current reading + personal usual-range status,
// period average with its own period comparison, interactive history with a
// shaded usual-range band, meaningful range controls, selected-day readout,
// recent readings disclosure and the shared method contract. Period-average
// change is never placed beside today's reading.
// =============================================================================
import { esc } from './screen-kit.js';
import { metricMethodHTML } from './metric-contract.js';
import {
  buildRecoveryMetricDetail, formatRecoveryValue, RECOVERY_RANGE_OPTIONS,
} from '../recovery-detail.js';
import { humanDay, formatMetricValue } from '../recovery-overview-model.js';
import { interactiveChartHTML, initInteractiveCharts } from '../charts/interactive-chart.js';

/** @type {Map<string,string>} */
const ranges = new Map();

function valueText(model, value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  const metric = {
    'recovery.sleep': 'sleepHours', 'recovery.hrv': 'hrv', 'recovery.resting-hr': 'restingHR',
    'recovery.soreness': 'soreness', 'recovery.mood': 'mood', 'recovery.steps': 'steps',
  }[model.metricId];
  return metric ? formatMetricValue(metric, value) : formatRecoveryValue(model.definition, value);
}

function periodComparisonHTML(model) {
  const c = model.comparison;
  if (!c) return '';
  if (!c.isComparable) {
    return `<p class="metric-detail__muted rm-compare-note">${esc(c.message || 'Not enough previous data to compare')}</p>`;
  }
  const rating = model.definition.unit === 'rating';
  const delta = model.averages?.previous != null && model.averages?.period != null
    ? Math.round((model.averages.period - model.averages.previous) * 10) / 10 : null;
  const pct = Math.abs(c.percentageChange || 0);
  const arrow = c.direction === 'up' ? '↑' : c.direction === 'down' ? '↓' : '→';
  const tone = c.favourable == null ? 'neutral' : c.favourable ? 'good' : 'caution';
  const rangeLabel = RECOVERY_RANGE_OPTIONS.find((entry) => entry.id === model.range)?.label.toLowerCase() || 'period';
  const change = rating
    ? `${arrow} ${delta == null ? '—' : `${delta > 0 ? '+' : ''}${delta}`}`
    : `${arrow} ${pct}%`;
  return `<div class="metric-comparison metric-comparison--${tone}">
    <strong>${esc(change)}</strong>
    <span>vs previous ${esc(rangeLabel)}${rating ? ' (points)' : ''}</span>
  </div>`;
}

function chartLegendHTML(model) {
  const showBand = !!model.normalRange && model.definition.unit !== 'rating';
  return `<div class="rm-chart__legend">
      <span><i class="rm-chart__key rm-chart__key--line" aria-hidden="true"></i>Your readings</span>
      ${showBand ? '<span><i class="rm-chart__key rm-chart__key--band" aria-hidden="true"></i>Your usual range</span>' : ''}
    </div>`;
}

function chartHTML(model) {
  const points = model.series.filter((point) => Number.isFinite(Number(point.value)));
  if (points.length < 2) {
    return `<div class="metric-chart-empty rm-chart"><strong>Not enough readings yet</strong><p>${esc(model.definition.empty)}</p></div>`;
  }
  const band = model.normalRange && model.definition.unit !== 'rating' ? model.normalRange : null;
  const values = points.map((point) => Number(point.value));
  const contributingByDate = new Map(model.contributing.map((row) => [row.date, row]));
  const chartPoints = points.map((point) => {
    const source = contributingByDate.get(point.date)?.sourceLabel || model.effectiveSource?.label || '';
    return {
      label: humanDay(point.date),
      fullLabel: humanDay(point.date, { weekday: true, year: true }),
      value: Number(point.value),
      valueText: valueText(model, point.value),
      previousText: band ? `Your usual range: ${valueText(model, band.low)} – ${valueText(model, band.high)}` : '',
      deltaText: source,
    };
  });
  const chart = interactiveChartHTML({
    width: 360,
    height: 204,
    padding: { top: 18, right: 10, bottom: 28, left: 44 },
    zeroBaseline: false,
    values,
    extraValues: band ? [band.low, band.high, band.median] : [],
    band: band ? { low: band.low, high: band.high } : null,
    points: chartPoints,
    yFormat: (value) => valueText(model, value),
    title: `${model.definition.label} history`,
    ariaLabel: `${model.definition.label} history across ${points.length} readings`,
    hideTitle: true,
    showExpand: true,
    chartClass: 'pg2-chart rm-chart',
    svgClass: 'pg2-chart__svg',
    areaClass: 'pg2-chart__area',
    lineClass: 'pg2-chart__line',
    dotClass: 'pg2-chart__dot',
    activeDotClass: 'pg2-chart__dot',
    dataSummary: `Show ${points.length} readings`,
    dataColumns: ['Date', model.definition.label, 'Source'],
    dataRows: points.map((point, index) => [
      chartPoints[index].fullLabel,
      chartPoints[index].valueText,
      contributingByDate.get(point.date)?.sourceLabel || '',
    ]),
    initialIndex: points.length - 1,
    hint: 'Tap or drag across the chart to inspect a reading.',
    keyboardHint: '← → arrow keys move the selection.',
  });
  return `<div class="rm-chart-wrap">${chart}${chartLegendHTML(model)}</div>`;
}

function readingsHTML(model) {
  if (!model.contributing.length) {
    return `<div class="metric-evidence-empty"><strong>No readings in this period</strong><p>${esc(model.definition.empty)}</p></div>`;
  }
  const rows = model.contributing.slice(0, 14).map((row) => `<li class="metric-evidence-row">
      <span class="metric-evidence-row__main">
        <strong>${esc(valueText(model, row.value))}</strong>
        <small>${esc(humanDay(row.date, { year: true }))}${row.sourceLabel ? ` · ${esc(row.sourceLabel)}` : ''}</small>
      </span>
    </li>`).join('');
  return `<details class="rm-readings" id="recoveryMetricReadings">
    <summary>Recent readings (${model.contributing.length})</summary>
    <ul class="metric-evidence-list">${rows}</ul>
    ${model.contributing.length > 14 ? `<p class="metric-detail__muted">Showing the 14 most recent of ${model.contributing.length} readings.</p>` : ''}
  </details>`;
}

/**
 * @param {any} state
 * @param {{id?:string, name?:string}} entity
 */
export function renderRecoveryMetricDetail(state, entity) {
  const container = document.getElementById('recoveryMetricDetail');
  if (!container) return;
  const metricId = entity?.id || '';

  const paint = () => {
    const range = ranges.get(metricId) || '4w';
    const model = buildRecoveryMetricDetail(state, metricId, { range });
    if (!model) {
      container.innerHTML = '<div class="metric-chart-empty"><strong>Metric unavailable</strong><p>This recovery metric is not registered.</p></div>';
      return;
    }
    const extraExclusions = model.exclusions.implausible
      ? [`${model.exclusions.implausible} outside a plausible range`]
      : [];
    const headline = model.empty
      ? model.emptyHeadline
      : valueText(model, model.latest?.value ?? model.value);
    const usualText = model.normalRange
      ? `${valueText(model, model.normalRange.low)} – ${valueText(model, model.normalRange.high)}`
      : (model.baseline?.current ? 'Not enough history yet' : 'Not available');
    const usualSub = model.normalRange ? `around ${valueText(model, model.normalRange.median)}` : 'Baseline still building';
    const averageText = model.averages?.period != null ? valueText(model, model.averages.period) : '—';
    const sourceLine = [model.latest?.sourceLabel || model.effectiveSource?.label, model.updatedText].filter(Boolean).join(' · ');
    const showBand = model.normalRange && model.definition.unit !== 'rating';
    const usualLabel = model.definition.unit === 'rating'
      ? (model.baseline?.baseline?.median != null ? `Usual ${valueText(model, model.baseline.baseline.median)}` : 'Still learning')
      : usualText;
    const usualValue = model.definition.unit === 'rating'
      ? ''
      : `<span class="rm-stat__value">${esc(usualLabel)}</span>`;
    const statusText = model.humanInterpretation || model.currentStateText || '';
    const statusTone = model.sourceConflict ? 'caution'
      : ['meaningful', 'sustained'].includes(String(model.baseline?.status || '')) && model.baseline?.favourable === false ? 'caution'
        : ['meaningful', 'sustained'].includes(String(model.baseline?.status || '')) && model.baseline?.favourable === true ? 'positive'
          : '';
    container.innerHTML = `<div class="rm-page">
      <header class="metric-detail__header rm-head">
        <p class="rc-kicker">Recovery metric</p>
        <h2 class="rc-title">${esc(model.definition.label)}</h2>
        <p class="rm-head__source">${esc(sourceLine)}</p>
        <div class="rm-head__value">
          <div class="metric-detail__value rm-latest">${esc(headline)}</div>
        </div>
        <p class="rm-head__interpretation${statusTone ? ` rm-head__interpretation--${statusTone}` : ''}">${esc(statusText || model.empty && model.definition.empty || (model.baseline ? 'Building your usual range.' : 'No usual range yet.'))}</p>
        ${model.sourceNote ? `<p class="rm-source-note" id="recoverySourceNote">${esc(model.sourceNote)}</p>` : ''}
      </header>

      <section class="rm-stats" aria-label="Current reading, usual range and averages">
        <div class="rm-stat"><span class="rm-stat__label">Current</span><strong class="rm-stat__value">${esc(headline)}</strong><small>${esc(model.latest?.date ? humanDay(model.latest.date, { weekday: true }) : 'Latest reading')}</small></div>
        <div class="rm-stat"><span class="rm-stat__label">Your usual range</span>${usualValue || `<strong class="rm-stat__value">${esc(usualLabel)}</strong>`}<small>${esc(usualSub)}</small></div>
        <div class="rm-stat rm-stat--average"><span class="rm-stat__label">Period average</span><strong class="rm-stat__value">${esc(averageText)}</strong><small>${esc(model.period.label)}</small>${periodComparisonHTML(model)}</div>
      </section>

      <section class="rm-section" aria-labelledby="recoveryMetricHistoryTitle">
        <div class="rm-section__head">
          <h3 id="recoveryMetricHistoryTitle">History</h3>
          <div class="metric-range" role="group" aria-label="History range">
            ${RECOVERY_RANGE_OPTIONS.map((option) => `<button type="button" data-recovery-metric-range="${esc(option.id)}" aria-pressed="${option.id === range}" class="${option.id === range ? 'is-selected' : ''}">${esc(option.label)}</button>`).join('')}
          </div>
        </div>
        ${chartHTML(model)}
      </section>

      <section class="rm-section" aria-labelledby="recoveryMetricReadingsTitle">
        <h3 id="recoveryMetricReadingsTitle" class="sr-only">Readings</h3>
        ${readingsHTML(model)}
      </section>

      ${metricMethodHTML({
        metricId: model.metricId,
        calculation: model.definition.calculation,
        source: model.effectiveSource?.label || model.definition.source,
        confidence: model.effectiveSource?.confidence || model.definition.confidence,
        recordCount: model.recordCount,
        recordNoun: model.periodNoun === 'check-ins' ? 'check-in' : 'reading',
        exclusions: { future: model.exclusions.future },
        extraExclusions,
        limitations: model.definition.limitations,
      })}
    </div>`;
    initInteractiveCharts(container);

    container.querySelectorAll('[data-recovery-metric-range]').forEach((button) => {
      button.addEventListener('click', () => {
        const next = button.getAttribute('data-recovery-metric-range') || '4w';
        ranges.set(metricId, next);
        paint();
        try { /** @type {HTMLElement|null} */ (container.querySelector(`[data-recovery-metric-range="${next}"]`))?.focus({ preventScroll: true }); } catch (_) { /* best effort */ }
      });
    });
  };
  paint();
}
