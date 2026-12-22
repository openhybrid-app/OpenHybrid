// @ts-check
// =============================================================================
// SET EFFORT — recorded closeness to failure, with coverage first.
//
// This is a Progress detail, not a second Strength Statistics screen. It reads
// the inherited Progress range, shows how much of the record has a rating, and
// only then describes the recorded split. Unrated and failure-only sets are
// counted as missing; they are never silently converted into a rating.
// =============================================================================
import { formatDayMonthShort, formatWeekRange, localDayKey } from '../../dates.js';
import { resolveRange } from '../ranges.js';
import { buildSetEffort } from '../intensity-mix.js';
import { dataTableDisclosure, stateBlock } from './band-kit.js';
import { esc } from './screen-kit.js';

const COUNT_LABEL = 'working set';
const SPLIT_LABELS = Object.freeze([
  { key: 'zeroToOne', label: '0 to 1' },
  { key: 'overOneToThree', label: 'Over 1 to 3' },
  { key: 'overThree', label: 'Over 3' },
]);

/** @param {number} value */
function pctText(value) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(/\.0$/, '');
}

/** @param {any} range */
function headHTML(range) {
  return `<header class="an-detail-head se-head">
    <div>
      <span class="an-detail-kicker">Strength</span>
      <h1>Set effort</h1>
    </div>
  </header>`;
}

/**
 * The shared row used under Main exercises and under Rep ranges in Strength
 * Statistics. It is a real drilldown, not a second chart.
 * @param {{ parentContext?: string, bandOrigin?: string, originKey?: string }} [options]
 */
export function setEffortRowHTML({ parentContext = 'hub', bandOrigin = 'exercises', originKey = '' } = {}) {
  const band = bandOrigin ? ` data-band-origin="${esc(bandOrigin)}"` : '';
  const origin = originKey ? ` data-set-effort-origin="${esc(originKey)}"` : '';
  return `<button type="button" class="se-entry" data-action="open-analytics" data-context="set-effort"
    data-parent-context="${esc(parentContext)}" data-preserve-week="true"${band}${origin}
    aria-label="Set effort: how close you trained to failure. Open detail.">
    <span class="se-entry__body">
      <strong>Set effort</strong>
      <span>How close you trained to failure</span>
    </span>
    <span class="se-entry__chevron" aria-hidden="true">›</span>
  </button>`;
}

/** @param {any} model */
function heroHTML(model) {
  const label = model.totalSets === 1 ? COUNT_LABEL : `${COUNT_LABEL}s`;
  const missing = model.unratedSets;
  return `<section class="se-hero" aria-label="Rating coverage">
    <p class="se-hero__value">${model.ratedSets} <span>of</span> ${model.totalSets}</p>
    <p class="se-hero__label">${esc(label)} rated</p>
    ${model.hasSplit ? `<p class="se-hero__share">${model.shareAtMost3}% at 3 or fewer reps left</p>
      <p class="se-hero__basis">Of rated working sets</p>` : ''}
    ${missing > 0 ? `<p class="se-hero__missing">${missing} ${missing === 1 ? 'working set' : 'working sets'} without a rating</p>` : ''}
  </section>`;
}

/** @param {any} model */
function splitHTML(model) {
  const rows = SPLIT_LABELS.map(({ key, label }) => {
    const count = model.counts[key];
    const share = model.shares[key] || 0;
    return `<li class="se-row">
      <div class="se-row__head">
        <span class="se-row__label">${esc(label)}</span>
        <span class="se-row__value">${count} · ${pctText(share)}%</span>
      </div>
      <span class="se-row__track" aria-hidden="true"><span class="se-row__bar" style="width:${share}%"></span></span>
    </li>`;
  }).join('');
  return `<section class="se-block" aria-labelledby="seSplitTitle">
    <h2 id="seSplitTitle">Reps left at the end of a set</h2>
    <p class="se-block__sub">Rated working sets only</p>
    <ul class="se-rows">${rows}</ul>
  </section>`;
}

/** @param {any} bucket @param {string} granularity @param {boolean} includeYear */
function bucketLabel(bucket, granularity, includeYear) {
  if (granularity === 'week') return formatDayMonthShort(bucket.startISO);
  if (granularity === 'year') return bucket.startISO.slice(0, 4);
  const date = new Date(`${bucket.startISO}T12:00:00`);
  if (Number.isNaN(date.getTime())) return bucket.startISO;
  return date.toLocaleDateString(undefined, {
    month: 'short',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
}

/** @param {any} bucket @param {string} granularity */
function tablePeriod(bucket, granularity) {
  let period;
  if (granularity === 'week') period = formatWeekRange(bucket.startISO, bucket.endISO) || bucket.startISO;
  else if (granularity === 'year') period = bucket.startISO.slice(0, 4);
  else {
    const date = new Date(`${bucket.startISO}T12:00:00`);
    period = Number.isNaN(date.getTime())
      ? bucket.startISO.slice(0, 7)
      : date.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  }
  return bucket.partial ? `${period} · Partial period` : period;
}

/** @param {any} trend */
function trendChartHTML(trend) {
  const buckets = trend.buckets;
  if (buckets.length < 2) return '';
  const W = 400;
  const H = 170;
  const PAD_L = 46;
  const PAD_R = 14;
  const PAD_T = 20;
  const PAD_B = 30;
  const chartW = W - PAD_L - PAD_R;
  const chartH = H - PAD_T - PAD_B;
  const x = (index) => PAD_L + (buckets.length === 1 ? chartW / 2 : (index / (buckets.length - 1)) * chartW);
  const y = (share) => PAD_T + chartH - (Math.max(0, Math.min(100, share)) / 100) * chartH;
  const grid = [100, 50, 0].map((value) => {
    const gy = y(value).toFixed(1);
    return `<line class="se-trend__grid" x1="${PAD_L}" y1="${gy}" x2="${W - PAD_R}" y2="${gy}"/>
      <text class="se-trend__axis" x="${PAD_L - 6}" y="${Number(gy) + 3.5}" text-anchor="end">${value}%</text>`;
  }).join('');

  /** @type {Array<Array<{ index: number, share: number }>>} */
  const segments = [];
  let run = [];
  buckets.forEach((bucket, index) => {
    if (bucket.eligible) run.push({ index, share: bucket.share });
    else {
      if (run.length >= 2) segments.push(run);
      run = [];
    }
  });
  if (run.length >= 2) segments.push(run);

  const lines = segments.map((segment) => {
    const d = segment.map((point, index) => `${index ? 'L' : 'M'}${x(point.index).toFixed(1)},${y(point.share).toFixed(1)}`).join(' ');
    return `<path class="se-trend__line" d="${d}"/>`;
  }).join('');
  const dots = buckets.map((bucket, index) => (bucket.eligible
    ? `<circle class="se-trend__dot" cx="${x(index).toFixed(1)}" cy="${y(bucket.share).toFixed(1)}" r="2.8"/>`
    : '')).join('');

  const includeYear = new Set(buckets.map((bucket) => bucket.startISO.slice(0, 4))).size > 1;
  const labelIndexes = [...new Set([0, Math.floor((buckets.length - 1) / 2), buckets.length - 1])]
    .filter((index) => index >= 0 && index < buckets.length);
  const dateLabels = labelIndexes.map((index, position) => {
    const anchor = position === 0 ? 'start' : position === labelIndexes.length - 1 ? 'end' : 'middle';
    return `<text class="se-trend__date" x="${x(index).toFixed(1)}" y="${H - 7}" text-anchor="${anchor}">${esc(bucketLabel(buckets[index], trend.granularity, includeYear))}</text>`;
  }).join('');
  const eligible = buckets.filter((bucket) => bucket.eligible);
  const aria = `Share of rated sets with 3 or fewer reps left: ${eligible.map((bucket) => `${bucket.share}% on ${bucketLabel(bucket, trend.granularity, false)}`).join(', ')}`;

  return `<div class="se-trend__chart">
    <svg viewBox="0 0 ${W} ${H}" class="se-trend__svg" role="img" aria-label="${esc(aria)}" focusable="false">
      ${grid}${lines}${dots}${dateLabels}
    </svg>
  </div>`;
}

/** @param {any} trend */
function trendHTML(trend) {
  if (!trend?.hasBucketData) return '';
  const showChart = trend.hasTrend;
  const note = showChart ? '' : '<p class="se-block__sub">Rate sets in two different periods to see a trend.</p>';
  const rows = trend.buckets
    .filter((bucket) => bucket.logged > 0)
    .map((bucket) => [
      tablePeriod(bucket, trend.granularity),
      `${bucket.rated} / ${bucket.logged}`,
      bucket.eligible ? `${bucket.atMost3} · ${bucket.share}%` : 'Too few ratings',
    ]);
  const table = rows.length
    ? dataTableDisclosure(['Period', 'Rated / logged', '3 or fewer reps left'], rows, 'Set effort by period')
    : '';
  return `<section class="se-block" aria-labelledby="seTrendTitle">
    <h2 id="seTrendTitle">Effort over time</h2>
    <p class="se-block__sub">Share of rated sets with 3 or fewer reps left</p>
    ${showChart ? trendChartHTML(trend) : ''}
    ${note}
    ${table}
  </section>`;
}

/** @param {any} model */
function methodHTML(model) {
  return `<details class="an-method se-method">
    <summary>How this is calculated</summary>
    <p>Reps in reserve (RIR) is how many more reps you think you could have done.</p>
    <p>${model.recordedCount} recorded as RIR · ${model.estimatedCount} estimated from set RPE</p>
    ${model.failureOnly > 0 ? `<p>${model.failureOnly} marked as failure without a rating. These are counted as unrated.</p>` : ''}
    <p>Warm-ups and unrated sets are excluded from the effort percentages.</p>
    ${model.hasSplit ? `<p>Average reps left: ${model.meanIsLowerBound ? 'at least ' : ''}${model.meanRir.toFixed(1)}</p>` : ''}
    ${model.meanIsLowerBound ? '<p>The logger saves 4+ as 4, so the average can be higher.</p>' : ''}
  </details>`;
}

/**
 * Mount the Set effort detail into #setEffortDetail.
 * @param {any} state
 * @param {{ rangeId?: string, rangeSpec?: any, startISO?: string, endISO?: string, todayISO?: string }} [options]
 */
export function renderSetEffort(state, options = {}) {
  const root = document.getElementById('setEffortDetail');
  if (!root) return;
  let range = null;
  try {
    range = resolveRange(options.rangeSpec ?? options.rangeId ?? '30d', options.todayISO || localDayKey(new Date()), {
      startISO: options.startISO,
      endISO: options.endISO,
    });
  } catch { /* render the error below */ }
  if (!range) {
    root.innerHTML = `${headHTML(null)}${stateBlock('error', {
      message: 'Couldn’t calculate set effort.',
      retry: { label: 'Try again', action: 'retry-set-effort' },
    })}`;
    return;
  }

  let model;
  try {
    model = buildSetEffort(state, { range });
  } catch (error) {
    console.error('Set effort calculation failed:', error);
    root.innerHTML = `${headHTML(range)}${stateBlock('error', {
      message: 'Couldn’t calculate set effort.',
      retry: { label: 'Try again', action: 'retry-set-effort' },
    })}`;
    return;
  }

  if (!model.hasSets) {
    root.innerHTML = `${headHTML(range)}${stateBlock('empty', {
      message: 'No working sets logged in this period.',
    })}${methodHTML(model)}`;
    return;
  }

  const stateCopy = !model.hasRatings
    ? `<div class="se-note"><p>No set effort recorded</p><p>In a workout, tap a set number to record reps in reserve.</p></div>`
    : (!model.hasSplit
      ? '<p class="se-note">Record effort on at least 3 sets to see the split.</p>'
      : '');

  root.innerHTML = `${headHTML(range)}
    ${heroHTML(model)}
    ${stateCopy}
    ${model.hasSplit ? splitHTML(model) : ''}
    ${model.hasSplit ? trendHTML(model.trend) : ''}
    ${methodHTML(model)}`;
}

