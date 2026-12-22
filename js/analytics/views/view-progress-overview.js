// @ts-check
// =============================================================================
// PROGRESS OVERVIEW VIEW (views/view-progress-overview.js) — Progress 2.0
//
// Presentation only for the Momentum hero, pinned upgrades, record book and
// interactive anatomical training map built by `progress-overview.js`. Formats
// raw values at the unit boundary; never derives a metric. All actions use
// registered destinations.
// =============================================================================
import { esc } from './screen-kit.js';
import { displayWeightString, fromCanonicalWeight } from '../../metrics/weight-unit.js';
import { formatVolume } from '../utils.js';
import { formatDayMonthShort } from '../../dates.js';
import { interactiveChartHTML } from '../charts/interactive-chart.js';
import { anatomyFigureHTML, ANATOMY_MUSCLE_KEYS } from '../anatomy.js';
import { MUSCLE_LABELS } from '../calculations/volume-landmarks.js';
import { recordNavigationData } from '../comparability.js';

const METRIC_OPTIONS = Object.freeze([
  { id: 'volume', label: 'Volume' },
  { id: 'sets', label: 'Sets' },
  { id: 'sessions', label: 'Sessions' },
]);

const RANGE_EYEBROW = Object.freeze({
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '3m': 'Last 3 months',
  '1y': 'Last 12 months',
  custom: 'Custom range',
  all: 'All time',
});

const FILTERS = Object.freeze([
  { id: 'all', label: 'All', unit: 'weighted sets' },
  { id: 'direct', label: 'Direct', unit: 'direct sets' },
  { id: 'assisting', label: 'Assisting', unit: 'assisting sets' },
]);

function metricValue(point, metric) {
  if (metric === 'sets') return Number(point?.workingSets) || 0;
  if (metric === 'sessions') return Number(point?.sessions) || 0;
  return Number(point?.volumeKg) || 0;
}

/** Compact Y-axis label (the full value is always in the tooltip/table). */
function axisText(value) {
  const number = Number(value) || 0;
  if (number <= 0) return '0';
  if (Math.abs(number) >= 1000000) return `${(number / 1000000).toFixed(1)}M`;
  if (Math.abs(number) >= 1000) {
    const thousands = number / 1000;
    return `${thousands >= 10 ? Math.round(thousands) : Math.round(thousands * 10) / 10}k`;
  }
  if (number < 10 && !Number.isInteger(number)) return String(Math.round(number * 10) / 10);
  return String(Math.round(number));
}

/** Human point value for tooltips, accessible table and chart description. */
function fullValue(value, metric, unit) {
  if (metric === 'volume') return formatVolume(value, unit);
  if (metric === 'sets') return `${Math.round(value)} working ${Math.round(value) === 1 ? 'set' : 'sets'}`;
  return `${Math.round(value)} strength ${Math.round(value) === 1 ? 'session' : 'sessions'}`;
}

function metricLabel(metric, unit) {
  if (metric === 'volume') return `Volume (${unit})`;
  if (metric === 'sets') return 'Working sets';
  return 'Strength sessions';
}

function chartTitle(metric) {
  if (metric === 'volume') return 'Volume lifted by period';
  if (metric === 'sets') return 'Working sets by period';
  return 'Strength sessions by period';
}

function liftWithSetup(lift, setupLabel = '', conventionLabel = '') {
  return [String(lift || ''), setupLabel, conventionLabel].filter(Boolean).join(' · ');
}

function recordContextAttrs(record, fallbackDate = '') {
  const nav = recordNavigationData(record, fallbackDate);
  return ` data-record-setup-key="${esc(nav.setupKey)}" data-record-cohort="${esc(nav.cohort)}"`
    + (nav.conventionLabel ? ` data-record-convention-label="${esc(nav.conventionLabel)}"` : '')
    + (nav.date ? ` data-record-date="${esc(nav.date)}"` : '');
}

function prText(point, unit) {
  const events = Array.isArray(point.prEvents) ? point.prEvents : [];
  if (!events.length) return '';
  const first = events[0];
  const more = events.length > 1 ? ` +${events.length - 1} more` : '';
  return `PR · ${liftWithSetup(first.lift, first.setupLabel, first.conventionLabel)} · ${displayWeightString(first.e1rm, unit)} ${unit}${more}`;
}

/**
 * Interactive Momentum chart with previous-period overlay, PR markers and
 * scrubbing. The headline total stays in the hero; the floating value shows the
 * selected bucket, so the two never repeat the same number.
 */
function storyChart(story, options) {
  const metric = options.metric === 'sets' || options.metric === 'sessions' ? options.metric : 'volume';
  const unit = options.unit === 'lbs' ? 'lbs' : 'kg';
  const points = Array.isArray(story.series) ? story.series : [];
  const values = points.map((point) => metricValue(point, metric));
  if (!points.length || !story.hasStrengthSeries || !values.some((value) => value > 0)) {
    return `<div class="pg2-chart__empty" role="status">
      <strong>No strength sessions in this range yet</strong>
      <span>Finish a workout and your momentum line appears here.</span>
    </div>`;
  }
  const previousValues = points.map((point) => {
    if (!point.previous) return 0;
    return metricValue(point.previous, metric);
  });
  const hasPreviousOverlay = previousValues.some((value) => value > 0);
  const chartPoints = points.map((point) => {
    const value = metricValue(point, metric);
    const previous = point.previous ? metricValue(point.previous, metric) : null;
    const pct = previous != null && previous > 0
      ? Math.round(((value - previous) / previous) * 100) : null;
    const singleDay = point.startISO === point.endISO;
    const action = singleDay
      ? { action: 'open-activities-day', date: point.startISO, label: `View ${formatDayMonthShort(point.startISO)} in History` }
      : { action: 'open-activities', label: 'Open training history' };
    return {
      label: point.label,
      fullLabel: point.fullLabel || point.label,
      value,
      valueText: value > 0 ? fullValue(value, metric, unit) : (singleDay ? 'Rest day · no strength session logged' : 'No strength session logged'),
      previousText: previous != null && previous > 0 ? `Previous period: ${fullValue(previous, metric, unit)}` : '',
      deltaText: pct != null ? `${pct > 0 ? '+' : ''}${pct}% vs previous period` : '',
      pr: prText(point, unit),
      action,
    };
  });
  const title = chartTitle(metric);
  const label = metricLabel(metric, unit);
  const tableRows = points.map((point, index) => [
    point.fullLabel || point.label,
    chartPoints[index].valueText,
  ]);
  const chart = interactiveChartHTML({
    width: 360,
    height: 204,
    padding: { top: 30, right: 12, bottom: 30, left: 42 },
    zeroBaseline: true,
    values,
    previousValues: hasPreviousOverlay ? previousValues : [],
    points: chartPoints,
    yFormat: axisText,
    title,
    ariaLabel: title,
    hideTitle: true,
    showExpand: true,
    chartClass: 'pg2-chart',
    svgClass: 'pg2-chart__svg',
    areaClass: 'pg2-chart__area',
    lineClass: 'pg2-chart__line',
    previousClass: 'pg2-chart__prev',
    dotClass: 'pg2-chart__dot',
    activeDotClass: 'pg2-chart__dot',
    markerClass: 'pg2-chart__pr',
    markerShape: 'diamond',
    dataSummary: 'Show chart data',
    dataColumns: ['Period', label],
    dataRows: tableRows,
    initialIndex: points.length - 1,
    hint: 'Tap or drag across the chart to inspect a period.',
    keyboardHint: '← → arrow keys move the selection.',
  });
  return `<div class="pg2-chart__meta"><span>${esc(title)}</span><span>${hasPreviousOverlay
    ? 'Dashed line · previous period'
    : (story.range?.id === 'all' ? 'All time' : 'No previous overlay')}</span></div>
    ${chart}`;
}

/** The headline number plus its unit/caption, split so the figure can be large. */
function heroFigure(metric, story, unit) {
  if (metric === 'sets') {
    return { value: String(Number(story.summary.workingSets) || 0), caption: 'working sets' };
  }
  if (metric === 'sessions') {
    return { value: String(Number(story.metrics.sessions) || 0), caption: 'strength sessions' };
  }
  const formatted = formatVolume(story.summary.volumeKg, unit);
  const match = /^([\d.,]+)\s*(.*)$/.exec(formatted) || [formatted, '0', unit];
  return { value: match[1], caption: `${match[2] || unit} lifted` };
}

/** Tasteful treatment for unavailable comparisons (never a blank or fake 0%). */
function comparisonPresentation(comparison, story, metric) {
  if (!comparison) {
    return { text: 'All-time view · no previous period', tone: 'unavailable' };
  }
  if (comparison.isComparable && comparison.percentageChange != null) {
    const pct = comparison.percentageChange;
    return {
      text: `${pct > 0 ? '+' : ''}${pct}% vs previous period`,
      tone: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat',
    };
  }
  if (comparison.currentValue > 0 && comparison.previousValue === 0) {
    return {
      text: `No prior ${story.previousRange?.label || 'period'} ${metric === 'sessions' ? 'sessions' : metric === 'sets' ? 'sets' : 'volume'} to compare`,
      tone: 'unavailable',
    };
  }
  if (comparison.currentValue === 0 && comparison.previousValue === 0) {
    return { text: 'No training in either period', tone: 'unavailable' };
  }
  return { text: comparison.message || 'Not enough previous data to compare', tone: 'unavailable' };
}

function trophyIcon() {
  return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
    <path d="M7 4h10v3a5 5 0 0 1-10 0V4Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M7 6H4.5v1.5A3.5 3.5 0 0 0 8 11M17 6h2.5v1.5A3.5 3.5 0 0 1 16 11M12 12v4M8.5 20h7M10 16h4l1 4H9l1-4Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

function medalIcon() {
  return `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
    <path d="M8 3l3 6M16 3l-3 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
    <circle cx="12" cy="15" r="5" fill="none" stroke="currentColor" stroke-width="1.8"/>
    <path d="M12 12.5l.8 1.6 1.7.2-1.2 1.2.3 1.7-1.6-.9-1.6.9.3-1.7-1.2-1.2 1.7-.2.8-1.6Z" fill="currentColor"/>
  </svg>`;
}

function arrowIcon() {
  return `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M6 12h11M13 7l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function recordValueText(card, unit) {
  const display = fromCanonicalWeight(card.e1rm, unit);
  return display != null ? `${displayWeightString(card.e1rm, unit)} ${unit}` : `${card.e1rm} ${unit}`;
}

function improvementText(card, unit) {
  if (card.kind !== 'pr' || card.previousBest <= 0 || !(card.deltaKg > 0)) return '';
  const deltaDisplay = fromCanonicalWeight(card.deltaKg, unit);
  const deltaWeight = deltaDisplay != null ? `${Number(deltaDisplay.toFixed(1))} ${unit}` : '';
  const pct = card.deltaPct != null ? ` · +${card.deltaPct}%` : '';
  return `+${deltaWeight}${pct}`;
}

function recordMeta(card, unit) {
  const dateText = card.date ? formatDayMonthShort(card.date) : '';
  if (card.kind === 'pr') {
    const previous = card.previousBest > 0 ? `from ${displayWeightString(card.previousBest, unit)} ${unit}` : '';
    return { previous, dateText, extra: card.prCount > 1 ? `${card.prCount} records` : '' };
  }
  return {
    previous: card.prCount > 0 ? `${card.prCount} est. PR${card.prCount === 1 ? '' : 's'}` : 'baseline',
    dateText,
    extra: '',
  };
}

function recordsHTML(story, unit) {
  const cards = story.records?.cards || [];
  if (!cards.length) return '';
  const featured = cards[0];
  const supporting = cards.slice(1, 5);
  const isFallback = story.records.isFallback;
  const kindLabel = isFallback ? 'All-time best · estimated 1RM' : 'Estimated 1RM PR';
  const featureValue = recordValueText(featured, unit);
  const featureMeta = recordMeta(featured, unit);
  const gain = improvementText(featured, unit);
  const featureLift = liftWithSetup(featured.lift, featured.setupLabel, featured.conventionLabel);
  const featureAria = `${featureLift}: ${kindLabel}, ${featureValue} estimated 1RM${featureMeta.previous ? `, ${featureMeta.previous}` : ''}${featureMeta.dateText ? `, ${featureMeta.dateText}` : ''}. Open exercise analytics.`;
  const feature = `<button type="button" class="pg2-record pg2-record--featured" data-action="open-analytics" data-context="exercise"
      data-entity="${esc(featured.liftId)}" data-entity-name="${esc(featured.lift)}"
      data-band-origin="overview"${featured.date ? ` data-date="${esc(featured.date)}"` : ''}${recordContextAttrs(featured, featured.date)}
      aria-label="${esc(featureAria)}">
      <span class="pg2-record__badge" aria-hidden="true">${trophyIcon()}</span>
      <span class="pg2-record__body">
        <span class="pg2-record__kind">${esc(kindLabel)}</span>
        <span class="pg2-record__lift">${esc(featureLift)}</span>
        <strong class="pg2-record__value num">${esc(featureValue)}</strong>
        <span class="pg2-record__meta">
          ${gain ? `<span class="pg2-record__gain">${esc(gain)}</span>` : ''}
          ${featureMeta.previous ? `<span>${esc(featureMeta.previous)}</span>` : ''}
          ${featureMeta.dateText ? `<span>${esc(featureMeta.dateText)}</span>` : ''}
          ${featureMeta.extra ? `<span>${esc(featureMeta.extra)}</span>` : ''}
        </span>
      </span>
      <span class="pg2-record__go" aria-hidden="true">Open lift ${arrowIcon()}</span>
    </button>`;

  const supportingHTML = supporting.length ? `<div class="pg2-records__list">
    ${supporting.map((card) => {
      const value = recordValueText(card, unit);
      const meta = recordMeta(card, unit);
      const cardGain = improvementText(card, unit);
      const cardLift = liftWithSetup(card.lift, card.setupLabel, card.conventionLabel);
      const aria = `${cardLift}: ${card.kind === 'pr' ? 'estimated 1RM PR' : 'all-time best'}, ${value} estimated 1RM${cardGain ? `, ${cardGain}` : ''}${meta.dateText ? `, ${meta.dateText}` : ''}. Open exercise analytics.`;
      return `<button type="button" class="pg2-record pg2-record--row" data-action="open-analytics" data-context="exercise"
          data-entity="${esc(card.liftId)}" data-entity-name="${esc(card.lift)}"
          data-band-origin="overview"${card.date ? ` data-date="${esc(card.date)}"` : ''}${recordContextAttrs(card, card.date)}
          aria-label="${esc(aria)}">
          <span class="pg2-record__row-icon" aria-hidden="true">${medalIcon()}</span>
          <span class="pg2-record__row-copy">
            <span class="pg2-record__row-lift">${esc(cardLift)}</span>
            <span class="pg2-record__meta">${esc([meta.dateText, meta.previous].filter(Boolean).join(' · '))}</span>
          </span>
          <span class="pg2-record__row-side">
            <strong class="pg2-record__row-value num">${esc(value)}</strong>
            ${cardGain ? `<span class="pg2-record__gain">${esc(cardGain)}</span>` : ''}
          </span>
          <span class="pg2-record__row-arrow" aria-hidden="true">${arrowIcon()}</span>
        </button>`;
    }).join('')}
  </div>` : '';

  return `<section class="pg2-records" aria-label="Record book">
    <div class="pg2-section-head">
      <div><span class="pg2-eyebrow">Achievements</span><h2>Record book</h2></div>
      <button type="button" class="pg2-link" data-action="open-records">All records ${arrowIcon()}</button>
    </div>
    <p class="pg2-section-sub">${isFallback
      ? 'Your best estimated 1RM by lift. Estimated from working sets, not a tested single.'
      : `${story.records.inRange || cards.length} recent estimated 1RM record${(story.records.inRange || cards.length) === 1 ? '' : 's'} in this period.`}</p>
    ${feature}
    ${supportingHTML}
  </section>`;
}

function sparklinePath(series) {
  const points = (series || []).filter((point) => Number(point.value) > 0);
  if (!points.length) return '';
  const values = points.map((point) => Number(point.value));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const spread = max - min || Math.max(1, max * 0.05);
  const W = 76;
  const H = 26;
  const coords = values.map((value, index) => {
    const x = points.length === 1 ? W / 2 : (index / (points.length - 1)) * W;
    const y = H - 3 - ((value - min) / spread) * (H - 6);
    return [x, Math.max(3, Math.min(H - 3, y))];
  });
  if (coords.length === 1) return `<circle cx="${coords[0][0].toFixed(1)}" cy="${coords[0][1].toFixed(1)}" r="2.6" class="pg2-pin__dot"></circle>`;
  const d = coords.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return `<path d="${d}" class="pg2-pin__line"></path><circle cx="${coords[coords.length - 1][0].toFixed(1)}" cy="${coords[coords.length - 1][1].toFixed(1)}" r="2.4" class="pg2-pin__dot"></circle>`;
}

function pinnedHTML(story, unit) {
  const pinned = Array.isArray(story.pinned) ? story.pinned : [];
  if (!pinned.length) return '';
  const cards = pinned.map((item) => {
    const changeTone = item.changeDirection === 'up' ? 'is-up' : item.changeDirection === 'down' ? 'is-down' : '';
    const change = item.changeText
      ? `<span class="pg2-pin__change ${changeTone}">${esc(item.changeText)}</span>`
      : '';
    const setupPrefix = item.setupLabel ? `${esc(item.setupLabel)} · ` : '';
    const meta = item.hasData
      ? `${setupPrefix}${esc(item.latestDate)}${change ? ` · ${change}` : ''}`
      : item.lastOutside
        ? `${setupPrefix}No sessions in range · last ${esc(item.lastOutside.dateLabel)}`
        : 'No sessions yet';
    const pinLabel = liftWithSetup(item.name, item.setupLabel);
    const aria = `${pinLabel}${item.hasData ? `: latest ${item.latestText}, ${item.latestDate}` : ', no sessions in this range'}. Open exercise analytics.`;
    return `<button type="button" class="pg2-pin" data-action="open-analytics" data-context="exercise" data-entity="${esc(item.id)}" data-entity-name="${esc(item.name)}" data-band-origin="overview"
        ${item.latestDateISO ? `data-date="${esc(item.latestDateISO)}"` : ''} aria-label="${esc(aria)}">
        <span class="pg2-pin__head"><span class="pg2-pin__name">${esc(pinLabel)}</span><span class="pg2-pin__star" aria-hidden="true">★</span></span>
        <span class="pg2-pin__value">${item.hasData ? esc(item.latestText) : '—'}</span>
        <span class="pg2-pin__meta">${meta}</span>
        <span class="pg2-pin__spark" aria-hidden="true">
          ${item.series.length ? `<svg viewBox="0 0 76 26" aria-hidden="true" focusable="false">${sparklinePath(item.series)}</svg>` : ''}
        </span>
      </button>`;
  }).join('');
  return `<section class="pg2-pinned" aria-label="Pinned exercises">
    <div class="pg2-section-head">
      <div><span class="pg2-eyebrow">Your lifts</span><h2>Pinned exercises</h2></div>
    </div>
    <div class="pg2-pinned__grid">${cards}</div>
  </section>`;
}

function creditText(value) {
  const number = Number(value) || 0;
  return number.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

function safeNumber(value) {
  return Number(value) || 0;
}

function trainingMapHTML(story, options) {
  const map = story.trainingMap;
  if (!map?.hasData) return '';
  const hidden = new Set(Array.isArray(options.hidden) ? options.hidden : []);
  const showBodyMap = !hidden.has('musclesBody');
  const rows = Array.isArray(map.muscles) ? map.muscles : [];
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const allRows = ANATOMY_MUSCLE_KEYS.map((key) => {
    const row = byKey.get(key);
    return {
      key,
      label: MUSCLE_LABELS[key] || row?.label || key.replace(/_/g, ' '),
      group: row?.group || '',
      sets: safeNumber(row?.sets),
      directSets: safeNumber(row?.directSets),
      assistingSets: safeNumber(row?.assistingSets),
      sharePct: safeNumber(row?.sharePct),
      deltaPct: row?.deltaPct ?? null,
      previousSets: row?.previousSets ?? null,
      deltaSets: row?.deltaSets ?? null,
      status: row?.status || 'none',
      sessions: safeNumber(row?.sessions),
      sessionsDelta: row?.sessionsDelta ?? null,
      lastTrainedISO: row?.lastTrainedISO || null,
      weekly: Array.isArray(row?.weekly) ? row.weekly : [],
      exercises: Array.isArray(row?.exercises) ? row.exercises : [],
      workouts: Array.isArray(row?.workouts) ? row.workouts : [],
    };
  });
  const requestedFilter = options.muscleFilter === 'direct' || options.muscleFilter === 'assisting'
    ? options.muscleFilter : 'all';
  const filterMeta = FILTERS.find((entry) => entry.id === requestedFilter) || FILTERS[0];
  const valueFor = (row) => requestedFilter === 'direct' ? row.directSets
    : requestedFilter === 'assisting' ? row.assistingSets : row.sets;
  const maxValue = Math.max(1, ...allRows.map(valueFor));
  /** @type {Record<string, number>} */
  const intensities = {};
  /** @type {Record<string, string>} */
  const valueText = {};
  for (const row of allRows) {
    const value = valueFor(row);
    intensities[row.key] = maxValue > 0 ? Math.min(1, value / maxValue) : 0;
    valueText[row.key] = `${creditText(value)} ${filterMeta.unit}`;
  }
  /** @type {Record<string, string>} */
  const labels = Object.fromEntries(allRows.map((row) => [row.key, row.label]));
  const requestedMuscle = options.selectedMuscle && ANATOMY_MUSCLE_KEYS.includes(options.selectedMuscle)
    ? options.selectedMuscle : null;
  const topTrained = [...allRows].filter((row) => row.sets > 0).sort((a, b) => b.sets - a.sets || a.label.localeCompare(b.label))[0];
  const selectedKey = requestedMuscle || topTrained?.key || ANATOMY_MUSCLE_KEYS[0];
  const selected = allRows.find((row) => row.key === selectedKey) || allRows[0];

  const filterButtons = FILTERS.map((entry) => `<button type="button"
      class="pg2-filter-chip${entry.id === requestedFilter ? ' is-selected' : ''}"
      data-pg-muscle-filter="${entry.id}" aria-pressed="${entry.id === requestedFilter ? 'true' : 'false'}">${entry.label}</button>`).join('');

  const anatomy = showBodyMap ? `<div class="pg2-map__anatomy session-map">
      <div class="pg2-map__toolbar">
        <div class="pg2-filter" role="group" aria-label="Muscle credit filter">${filterButtons}</div>
        <label class="pg2-muscle-select">
          <span class="sr-only">Inspect a muscle</span>
          <select data-pg-map-muscle aria-label="Inspect a muscle">
            ${ANATOMY_MUSCLE_KEYS.map((key) => {
              const row = allRows.find((entry) => entry.key === key);
              return `<option value="${esc(key)}"${key === selectedKey ? ' selected' : ''}>${esc(row?.label || MUSCLE_LABELS[key] || key)}</option>`;
            }).join('')}
          </select>
        </label>
      </div>
      <div class="pg2-anatomy__views">
        <figure class="pg2-anatomy__figure">
          <figcaption>Front</figcaption>
          ${anatomyFigureHTML({
            view: 'front', intensities, labels, valueText, selected: selectedKey, interactive: true,
            ariaLabel: `Front anatomical training map showing ${filterMeta.unit}`,
          })}
        </figure>
        <figure class="pg2-anatomy__figure">
          <figcaption>Back</figcaption>
          ${anatomyFigureHTML({
            view: 'back', intensities, labels, valueText, selected: selectedKey, interactive: true,
            ariaLabel: `Rear anatomical training map showing ${filterMeta.unit}`,
          })}
        </figure>
      </div>
      <div class="pg2-anatomy__legend" aria-hidden="true">
        <span><i class="bm-swatch bm-base"></i>None</span>
        <span><i class="bm-swatch bm-h1"></i>Less</span>
        <span><i class="bm-swatch bm-h2"></i>Some</span>
        <span><i class="bm-swatch bm-h3"></i>More</span>
        <span><i class="bm-swatch bm-h4"></i>Most</span>
        <small>Relative to your hardest-trained muscle</small>
      </div>
    </div>` : '';

  const selectedValue = valueFor(selected);
  const directWidth = selected.sets > 0 ? Math.max(0, Math.min(100, (selected.directSets / selected.sets) * 100)) : 0;
  const assistingWidth = selected.sets > 0 ? Math.max(0, 100 - directWidth) : 0;
  const shortUnit = requestedFilter === 'direct' ? 'direct' : requestedFilter === 'assisting' ? 'assist' : 'sets';
  const previousNote = selected.previousSets == null
    ? 'No previous-period work for this muscle to compare.'
    : selected.deltaSets === 0
      ? `Matched the previous period (${creditText(selected.previousSets)} sets).`
      : `${selected.deltaSets > 0 ? '+' : ''}${creditText(selected.deltaSets)} sets vs previous period (was ${creditText(selected.previousSets)}).`;
  const weekly = selected.weekly.length
    ? selected.weekly.map((week) => ({
      ...week,
      value: requestedFilter === 'direct' ? safeNumber(week.directSets)
        : requestedFilter === 'assisting' ? safeNumber(week.assistingSets) : safeNumber(week.sets),
    }))
    : [];
  const weekMax = Math.max(1, ...weekly.map((week) => week.value));
  const trend = weekly.length ? `<div class="pg2-map__trend">
      <div class="pg2-map__subhead"><span>Last 8 weeks</span><small>${esc(filterMeta.label)} sets / week</small></div>
      <div class="pg2-trend" role="img" aria-label="${esc(`${selected.label} last 8 weeks: ${weekly.map((week) => `${week.label} ${creditText(week.value)}`).join(', ')}`)}">
        ${weekly.map((week) => `<span class="pg2-trend__col"><i style="height:${Math.max(4, (week.value / weekMax) * 100).toFixed(1)}%"></i><small>${esc(week.label.split(' ')[0])}</small></span>`).join('')}
      </div>
    </div>` : '';
  const contributors = selected.exercises.length
    ? selected.exercises.slice(0, 4).map((exercise) => `<button type="button" class="pg2-contrib" data-action="open-analytics"
        data-context="exercise" data-entity="${esc(exercise.id)}" data-entity-name="${esc(exercise.name)}" data-band-origin="overview">
        <span class="pg2-contrib__name">${esc(exercise.name)}</span>
        <span class="pg2-contrib__meta">${esc(`${creditText(requestedFilter === 'direct' ? exercise.directSets : requestedFilter === 'assisting' ? exercise.assistingSets : exercise.sets)} ${requestedFilter === 'all' ? 'credits' : requestedFilter === 'direct' ? 'direct' : 'assisting'} · ${exercise.sessions} session${exercise.sessions === 1 ? '' : 's'}`)}</span>
        <span class="pg2-contrib__arrow" aria-hidden="true">${arrowIcon()}</span>
      </button>`).join('')
    : '<p class="pg2-map__empty">No mapped exercises in this range.</p>';
  const workouts = selected.workouts.length
    ? selected.workouts.slice(0, 3).map((workout) => `<button type="button" class="pg2-contrib" data-action="open-activity-detail" data-activity-id="${esc(workout.id)}">
        <span class="pg2-contrib__name">${esc(workout.title)}</span>
        <span class="pg2-contrib__meta">${esc(`${workout.dateLabel} · ${workout.workingSets} set${workout.workingSets === 1 ? '' : 's'}`)}</span>
        <span class="pg2-contrib__arrow" aria-hidden="true">${arrowIcon()}</span>
      </button>`).join('')
    : '<p class="pg2-map__empty">No contributing workouts in this range.</p>';

  const topRows = [...allRows].filter((row) => row.sets > 0)
    .sort((a, b) => valueFor(b) - valueFor(a) || a.label.localeCompare(b.label))
    .slice(0, 5)
    .map((row) => {
      const value = valueFor(row);
      return `<li class="pg2-muscle">
        <span class="pg2-muscle__name">${esc(row.label)}</span>
        <span class="pg2-muscle__value num">${esc(creditText(value))} <small>${esc(shortUnit)}</small></span>
        <span class="pg2-muscle__track" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, (value / maxValue) * 100)).toFixed(1)}%"></i></span>
      </li>`;
    }).join('');

  return `<section class="pg2-map" aria-label="Training map">
    <div class="pg2-section-head">
      <div><span class="pg2-eyebrow">Muscle focus</span><h2>Training map</h2></div>
      <button type="button" class="pg2-link" data-action="open-analytics" data-context="muscle-load" data-band-origin="overview">Muscle load ${arrowIcon()}</button>
    </div>
    <div class="pg2-map__card${showBodyMap ? '' : ' pg2-map__card--text'}">
      ${anatomy}
      <div class="pg2-map__detail" aria-live="polite">
        <div class="pg2-map__detail-head">
          <div>
            <span class="pg2-eyebrow">Selected muscle</span>
            <h3 class="pg2-map__muscle">${esc(selected.label)}</h3>
          </div>
          <div class="pg2-map__total">
            <strong class="num">${esc(creditText(selectedValue))}</strong>
            <span>${esc(filterMeta.unit)}</span>
          </div>
        </div>
        <div class="pg2-map__split" role="img" aria-label="${esc(`${selected.label}: ${creditText(selected.directSets)} direct sets, ${creditText(selected.assistingSets)} assisting sets`)}">
          <span class="pg2-map__split-direct" style="width:${directWidth.toFixed(1)}%"></span>
          <span class="pg2-map__split-assist" style="width:${assistingWidth.toFixed(1)}%"></span>
        </div>
        <p class="pg2-map__split-legend"><span><b>${esc(creditText(selected.directSets))}</b> direct</span><span><b>${esc(creditText(selected.assistingSets))}</b> assisting</span></p>
        <p class="pg2-map__compare">${esc(previousNote)}</p>
        ${trend}
        <div class="pg2-map__subhead"><span>Contributing exercises</span><small>${selected.exercises.length} mapped</small></div>
        <div class="pg2-contrib-list">${contributors}</div>
        <div class="pg2-map__subhead"><span>Contributing workouts</span><small>Exact evidence</small></div>
        <div class="pg2-contrib-list">${workouts}</div>
      </div>
      <ol class="pg2-muscles" aria-label="Top muscles by ${esc(filterMeta.unit)}">${topRows}</ol>
    </div>
    <p class="pg2-map__note">Estimated weighted sets · a compound set credits its primary mover more than assisting muscles. Not a measure of muscle growth.</p>
  </section>`;
}

/**
 * The complete Progress 2.0 overview: momentum hero (with the period summary
 * strip inside it), pinned exercises, record book and training map.
 * `summaryHtml` is the shared period-summary markup owned by the hub so both
 * layouts stay identical.
 *
 * @param {any} story
 * @param {{
 *   metric?: string,
 *   unit?: string,
 *   summaryHtml?: string,
 *   hidden?: string[],
 *   selectedMuscle?: string,
 *   muscleFilter?: string,
 * }} [options]
 */
export function overviewHTML(story, options = {}) {
  if (!story?.hasData) return '';
  const unit = options.unit === 'lbs' ? 'lbs' : 'kg';
  const metric = METRIC_OPTIONS.some((entry) => entry.id === options.metric) ? options.metric : 'volume';
  const figure = heroFigure(metric, story, unit);
  const delta = comparisonPresentation(story.comparisons?.[metric], story, metric);
  const eyebrow = `${RANGE_EYEBROW[story.range?.id] || 'Selected period'} · Momentum`;
  const metricChips = METRIC_OPTIONS.map((option) => `<button type="button"
    class="pg2-metric-chip${option.id === metric ? ' is-selected' : ''}"
    data-pg-story-metric="${option.id}" aria-pressed="${option.id === metric ? 'true' : 'false'}">${option.label}</button>`).join('');

  const hero = `<section class="pg2-overview" aria-label="Training momentum">
    <div class="pg2-hero">
      <div class="pg2-hero__glow" aria-hidden="true"></div>
      <div class="pg2-hero__top">
        <div class="pg2-hero__head">
          <span class="pg2-eyebrow">${esc(eyebrow)}</span>
          <span class="pg2-hero__period">${esc(story.range?.spanLabel || 'Selected period')}</span>
        </div>
        <div class="pg2-metrics" role="group" aria-label="Overview metric">${metricChips}</div>
      </div>
      <div class="pg2-hero__main">
        <div class="pg2-hero__figure num"><strong>${esc(figure.value)}</strong><span>${esc(figure.caption)}</span></div>
        <p class="pg2-delta pg2-delta--${esc(delta.tone)}">${esc(delta.text)}</p>
      </div>
      ${storyChart(story, { metric, unit })}
      ${options.summaryHtml || ''}
    </div>
  </section>`;

  return `${hero}${pinnedHTML(story, unit)}${recordsHTML(story, unit)}${trainingMapHTML(story, options)}`;
}
