// @ts-check
// =============================================================================
// RECOVERY VIEW (analytics/views/view-recovery.js) — Direction C Momentum-led
//
// One calm Progress detail page: a compact readiness summary with a five-band
// scale (matching the readiness status thresholds), an interactive 14/28-day
// trend (recorded today vs reconstructed estimates clearly distinguished), one
// practical decision shared with Home and Train, four routine metric rows plus
// meaningful exceptions, a chart-led training-load overview, and the optional
// daily check-in. Progressive disclosure routes every other metric through
// "All recovery metrics"; detailed evidence lives in metric drilldowns.
//
// Presentation only. Every number comes from the canonical owners:
// buildReadinessSnapshot, buildRecoveryBrief (recovery-overview-model.js) and
// buildHybridTrainingLoad. No second readiness score and no DOM-derived data.
// =============================================================================
import { saveStateToLocalStorage } from '../../state.js';
import { healthSeries } from '../../health/health-sources.js';
import { escapeHtml } from '../../util.js';
import { showToast } from '../../toast.js';
import {
  wellnessEntryFromInput, wellnessHasObservation, wellnessRatingValue, wellnessSleepValue, wellnessValuePresent,
} from '../../metrics/wellness.js';
import { buildReadinessSnapshot, buildReadinessTrend } from '../readiness.js';
import {
  buildRecoveryBrief, humanDay, humanEvidenceLabel, humanLongDay, relativeDayLabel,
  readinessBandLayout, readinessBand,
} from '../recovery-overview-model.js';
import { buildHybridTrainingLoad } from '../../metrics/hybrid-load.js';
import { durationMix, formatMinutes, loadHeadline, loadStatusPhrase } from '../hybrid-load-view.js';
import { interactiveChartHTML, initInteractiveCharts } from '../charts/interactive-chart.js';
import { formatDayMonthShort, todayKey } from '../../dates.js';

const esc = (value) => escapeHtml(value);
function qs(id) { return document.getElementById(id); }

// Kept for compatibility with the preserved analytics position/settings helpers.
// The unified screen has no Overview/Stats split.
let _recoveryTab = 'overview';
export function setRecoveryTab(tab) { _recoveryTab = tab === 'stats' ? 'stats' : 'overview'; }
export function getRecoveryTab() { return _recoveryTab; }

let _trendDays = 14;

function titleCaseFirst(text) {
  const value = String(text || '');
  return value ? `${value[0].toUpperCase()}${value.slice(1)}` : '';
}

export function humanReadinessStatus(status) {
  const map = {
    'Rest Advised': 'Needs rest', 'Needs rest': 'Needs rest', Peak: 'Peak', Ready: 'Ready',
    'Developing read': 'Developing read', Moderate: 'Moderate', Low: 'Low',
  };
  return map[String(status || '')] || titleCaseFirst(status || 'No signal');
}

function sparkSvg(points) {
  if (!points || !points.length) return '';
  return `<svg class="rc-spark" viewBox="0 0 60 20" width="60" height="20" aria-hidden="true" focusable="false">
    <polyline points="${esc(points)}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

/** Five proportional bands matching readinessStatus thresholds, not a generic gauge. */
function readinessScaleHTML(brief, headline) {
  const score = Number(brief.score);
  const active = readinessBand(score);
  if (!active) return '';
  const layout = readinessBandLayout();
  const pct = Math.max(0, Math.min(100, score));
  return `<div class="rc-range rc-scale" role="img" aria-label="${esc(`Readiness ${Math.round(score)} out of 100: ${active.label} (${active.from} to ${active.to}). ${headline}`)}" data-status="${esc(active.key)}">
      <div class="rc-scale__track" aria-hidden="true">
        ${layout.map((band) => `<span class="rc-scale__seg rc-scale__seg--${esc(band.key)}${band.key === active.key ? ' is-active' : ''}" style="width:${band.widthPct.toFixed(2)}%"></span>`).join('')}
        <span class="rc-scale__mark" style="left:${pct}%"></span>
      </div>
      <div class="rc-scale__labels" aria-hidden="true">
        ${layout.map((band) => `<span class="${band.key === active.key ? 'is-active' : ''}">${esc(band.label)}</span>`).join('')}
      </div>
    </div>`;
}

function trendChartHTML(brief, trend) {
  const points = (trend?.points || []).filter((point) => Number.isFinite(Number(point.score)));
  if (points.length < 2) return '';
  const values = points.map((point) => Number(point.score));
  const recordedIndexes = [];
  const rows = [];
  const chartPoints = points.map((point, index) => {
    const recorded = point.recorded === true || point.authoritative === true;
    if (recorded) recordedIndexes.push(index);
    const status = point.limited
      ? 'Limited signal'
      : humanReadinessStatus(point.status);
    const day = point.date === brief.todayISO ? 'Today' : humanDay(point.date);
    const fullDay = humanDay(point.date, { weekday: true });
    const valueText = `${Math.round(Number(point.score))} / 100 · ${status}`;
    const basis = recorded ? 'Recorded today' : 'Estimated from daily signals';
    rows.push([`${fullDay}${recorded ? ' · Today' : ''}`, valueText, recorded ? 'Recorded' : 'Estimated']);
    return {
      label: day,
      fullLabel: `${fullDay}${recorded ? ' · Today' : ' · Estimate'}`,
      value: Number(point.score),
      valueText,
      previousText: recorded ? 'Recorded readiness snapshot' : 'Reconstructed from your recorded daily signals — not a recorded score',
      deltaText: basis,
    };
  });
  const hasEstimated = recordedIndexes.length < points.length;
  const lineClass = hasEstimated ? 'rc-trend__line rc-trend__line--estimated' : 'rc-trend__line';
  return interactiveChartHTML({
    width: 360,
    height: 196,
    padding: { top: 16, right: 10, bottom: 28, left: 34 },
    zeroBaseline: false,
    yDomain: { min: 0, max: 100 },
    values,
    points: chartPoints,
    yFormat: (value) => `${Math.round(Number(value))}`,
    title: 'Readiness trend',
    ariaLabel: `Readiness trend for the last ${trend.days} days`,
    hideTitle: true,
    showExpand: true,
    chartClass: 'pg2-chart rc-trend-chart',
    svgClass: 'pg2-chart__svg',
    areaClass: 'pg2-chart__area',
    lineClass,
    dotClass: 'rc-trend__dot',
    activeDotClass: 'pg2-chart__dot',
    recordedIndexes,
    dataSummary: `Show ${trend.days}-day data`,
    dataColumns: ['Day', 'Readiness', 'Basis'],
    dataRows: rows,
    initialIndex: points.length - 1,
    hint: 'Tap or drag across the chart to inspect a day.',
    keyboardHint: '← → arrow keys move the selection.',
  });
}

function trendHTML(brief, trend) {
  const chart = trendChartHTML(brief, trend);
  if (!chart) return '';
  const first = trend.points[0];
  const last = trend.points[trend.points.length - 1];
  const hasEstimated = trend.points.some((point) => point.recorded !== true && point.authoritative !== true);
  const hasRecorded = trend.points.some((point) => point.recorded === true || point.authoritative === true);
  const caption = hasRecorded && last?.date === brief.todayISO
    ? `Last ${trend.days} days · today is your recorded readiness; earlier points are reconstructed estimates from your recorded daily signals.`
    : `Last ${trend.days} days · no current readiness reading today; points are reconstructed estimates from your recorded daily signals.`;
  return `<div class="rc-trend" data-trend-days="${trend.days}">
    <div class="rc-trend__tools">
      <span class="rc-trend__label">Readiness trend</span>
      <div class="rc-trend__ranges" role="group" aria-label="Readiness trend range">
        ${[14, 28].map((days) => `<button type="button" data-recovery-trend-days="${days}" aria-pressed="${trend.days === days}" class="${trend.days === days ? 'is-selected' : ''}">${days} days</button>`).join('')}
      </div>
    </div>
    <div class="rc-trend__chart" id="readinessTrendChart">${chart}</div>
    <div class="rc-trend__legend">
      ${hasRecorded ? '<span><i class="rc-trend__key rc-trend__key--recorded" aria-hidden="true"></i>Recorded today</span>' : ''}
      ${hasEstimated ? '<span><i class="rc-trend__key rc-trend__key--estimated" aria-hidden="true"></i>Estimated from daily signals</span>' : ''}
    </div>
    <p class="rc-trend__caption">${esc(caption)}</p>
  </div>`;
}

export function metricRowHTML(row) {
  const attrs = row.entity
    ? `type="button" data-action="open-analytics" data-context="recovery-metric" data-entity="${esc(row.entity)}" data-entity-name="${esc(row.label)}" data-parent-context="recovery" data-metric-id="${esc(row.entity)}"`
    : 'type="button" data-action="open-wellness-checkin"';
  const tag = row.entity || ['perceivedRecovery', 'energy', 'soreness'].includes(row.id) ? 'button' : 'div';
  const open = tag === 'button'
    ? `<button class="rc-metric" ${attrs} aria-label="${esc(`${row.label}: ${row.valueText || row.stateText}. ${row.stateText}. Open details`)}">`
    : '<div class="rc-metric">';
  const close = tag === 'button' ? '</button>' : '</div>';
  const chevron = tag === 'button' ? '<span class="rc-metric__chev" aria-hidden="true">›</span>' : '';
  const tone = row.tone && row.tone !== 'neutral' ? ` rc-metric__state--${esc(row.tone)}` : '';
  return `${open}
    <span class="rc-metric__main">
      <span class="rc-metric__label">${esc(row.label)}</span>
      <span class="rc-metric__state${tone}">${esc(row.stateText)}</span>
    </span>
    <span class="rc-metric__right">
      <strong class="rc-metric__value">${esc(row.valueText || '—')}</strong>
      ${row.spark ? sparkSvg(row.spark) : ''}
      ${chevron}
    </span>
  </${tag}>`;
}

function emptyRecoveryHTML(brief) {
  if (brief.dataAvailability?.hasNonLoadSignal) return '';
  if (brief.dataAvailability?.stale) {
    const last = relativeDayLabel(brief.latestDate, brief.todayISO) || 'earlier';
    return `<section class="rc-empty-panel" id="recoveryEmptyState" aria-labelledby="rcEmptyTitle">
    <h2 id="rcEmptyTitle">Refresh your recovery data</h2>
    <p>Your usual-range rows show your last readings from ${esc(last)}. Sync Garmin Connect or Health Connect, or log a daily check-in to update today’s readiness.</p>
    <div class="rc-empty-panel__actions">
      <button type="button" class="rc-btn rc-btn--quiet" data-action="open-settings" data-page="connections.integrations">Connected services</button>
    </div>
  </section>`;
  }
  return `<section class="rc-empty-panel" id="recoveryEmptyState" aria-labelledby="rcEmptyTitle">
    <h2 id="rcEmptyTitle">No recovery readings yet</h2>
    <p>Connect Garmin Connect or Health Connect in Settings, or log a daily check-in to see your usual range and today’s readiness.</p>
    <div class="rc-empty-panel__actions">
      <button type="button" class="rc-btn rc-btn--quiet" data-action="open-settings" data-page="connections.integrations">Connected services</button>
    </div>
  </section>`;
}

function readinessSummaryHTML(brief, today) {
  const stale = brief.dataAvailability?.stale === true;
  const headline = brief.baselineBuilding ? 'Building your usual range'
    : stale ? 'Not up to date'
      : brief.limited ? 'Limited signal'
        : !brief.dataAvailability.hasNonLoadSignal ? 'Limited signal'
          : humanReadinessStatus(brief.status);
  const subline = brief.baselineBuilding
    ? brief.decision?.sentence || 'Keep logging workouts and check-ins; readiness starts once there is enough history.'
    : stale
      ? brief.decision?.sentence || `Your last recovery readings are from ${relativeDayLabel(brief.latestDate, today) || 'earlier'}. Sync or log a check-in for today’s read.`
      : !brief.dataAvailability.hasNonLoadSignal
        ? brief.decision?.sentence || 'Connect a service or log a check-in to see your recovery context for today.'
        : brief.limited
          ? brief.decision?.sentence || 'One signal available — add a check-in or another reading for a fuller picture.'
          : `${brief.summaryLine || titleCaseFirst(brief.sentence)}`;
  const showTrend = brief.supported && brief.trend?.points?.length >= 2;
  const decisionKind = brief.decision?.kind || '';
  return `<section class="rc-summary" id="readinessDashboard" data-decision-kind="${esc(decisionKind)}" aria-labelledby="rcReadinessLabel">
    <div class="rc-summary__top">
      <div class="rc-summary__headline">
        <p class="rc-kicker" id="rcReadinessLabel">Today’s readiness</p>
        ${brief.supported
          ? `<div class="rc-score"><strong class="rc-score__number">${esc(String(brief.score))}</strong><span class="rc-score__unit">/ 100</span><span class="rc-score__status">${esc(headline)}</span></div>`
          : `<h2 class="rc-summary__status">${esc(headline)}</h2>`}
        <p class="rc-summary__text">${esc(subline)}</p>
      </div>
      <span class="rc-updated">${esc(brief.updatedText)}</span>
    </div>
    ${brief.supported ? readinessScaleHTML(brief, headline) : ''}
    ${showTrend ? trendHTML(brief, brief.trend) : ''}
  </section>`;
}

function trainingLoadOverviewHTML(load) {
  if (!load.hasData) {
    return `<section class="rc-section" id="hybridLoadOverview" aria-labelledby="rcLoadTitle">
      <div class="rc-section__head"><h2 class="rc-section__title" id="rcLoadTitle">Training load</h2></div>
      <div class="rc-empty-panel rc-empty-panel--compact">
        <p>Training load builds as you log strength sessions, runs or sync activities.</p>
        <button type="button" class="rc-btn rc-btn--quiet" data-action="open-settings" data-page="connections.integrations">Connect a source</button>
      </div>
    </section>`;
  }
  const s = load.summary;
  const d = load.dimensions;
  const daily = load.series?.daily7 || [];
  const maxDay = Math.max(1, ...daily.map((row) => Number(row.strengthLoad) + Number(row.cardioLoad)));
  const mix = durationMix(load);
  const bars = daily.map((row) => {
    const strengthPct = Math.round((Number(row.strengthLoad) / maxDay) * 100);
    const cardioPct = Math.round((Number(row.cardioLoad) / maxDay) * 100);
    const dayLabel = humanDay(row.date);
    const detail = `${dayLabel}: resistance ${Math.round(row.strengthLoad)} load points, cardio ${Math.round(row.cardioLoad)} load points`;
    return `<span class="rc-load-bar" role="img" aria-label="${esc(detail)}" title="${esc(detail)}">
      <span class="rc-load-bar__col">
        <i class="rc-load-bar__seg rc-load-bar__seg--strength" style="height:${strengthPct}%"></i>
        <i class="rc-load-bar__seg rc-load-bar__seg--cardio" style="height:${cardioPct}%"></i>
      </span>
      <span class="rc-load-bar__day">${esc(humanDay(row.date).split(' ')[0])}</span>
    </span>`;
  }).join('');
  const mixBar = mix.total > 0
    ? `<div class="rc-mix" role="img" aria-label="${esc(`Training time by activity: ${mix.segments.map((segment) => `${segment.label} ${formatMinutes(segment.minutes)}`).join(', ')}`)}">
        ${mix.segments.map((segment) => `<span class="rc-mix__seg rc-mix__seg--${esc(segment.id)}" style="width:${segment.pct}%"></span>`).join('')}
      </div>
      <ul class="rc-mix__legend">
        ${mix.segments.map((segment) => `<li><span class="rc-dot rc-dot--${esc(segment.id)}" aria-hidden="true"></span><span>${esc(segment.label)}</span><strong>${esc(formatMinutes(segment.minutes))}</strong></li>`).join('')}
      </ul>`
    : '';
  const walking = load.walking.minutes7 > 0
    ? `<p class="rc-load__note">Walking · ${esc(formatMinutes(load.walking.minutes7))} tracked separately as time on feet, not training load.</p>`
    : '';
  return `<section class="rc-section" id="hybridLoadOverview" aria-labelledby="rcLoadTitle">
    <div class="rc-section__head">
      <h2 class="rc-section__title" id="rcLoadTitle">Training load</h2>
      <button type="button" class="rc-link" data-action="open-analytics" data-context="training-load" data-parent-context="recovery" aria-label="Open training load details">Details <span aria-hidden="true">›</span></button>
    </div>
    <p class="rc-load__lede">${esc(loadHeadline(load))}</p>
    <div class="rc-load-bars" role="group" aria-label="${esc(`Daily training load for the last 7 days: resistance ${Math.round(s.resistanceLoad7)} load points, cardio ${Math.round(s.cardiovascularRatedLoad7)} load points`)}">${bars}</div>
    <div class="rc-load__legend"><span><i class="rc-dot rc-dot--strength" aria-hidden="true"></i>Resistance · sRPE load</span><span><i class="rc-dot rc-dot--cardio" aria-hidden="true"></i>Cardio &amp; conditioning · sRPE load</span></div>
    <div class="rc-load__figures">
      <div><span>Resistance</span><strong>${esc(String(Math.round(s.resistanceLoad7)))} <small>load pts</small></strong><small>${esc(loadStatusPhrase(d.resistance.tolerance))}</small></div>
      <div><span>Cardio &amp; conditioning</span><strong>${esc(String(Math.round(s.cardiovascularRatedLoad7)))} <small>load pts</small></strong><small>${esc(loadStatusPhrase(d.cardiovascular.tolerance))}</small></div>
    </div>
    ${mixBar}
    ${walking}
    <p class="rc-load__note">Load points are session RPE × minutes. Resistance and cardio are shown on their own terms, never as one combined score.</p>
  </section>`;
}

function bindTrendButtons(root, getState, today) {
  root.querySelectorAll('[data-recovery-trend-days]').forEach((button) => {
    button.addEventListener('click', () => {
      const next = Number(button.getAttribute('data-recovery-trend-days')) === 28 ? 28 : 14;
      if (next === _trendDays) return;
      _trendDays = next;
      const state = getState();
      const snapshot = buildReadinessSnapshot(state, { todayISO: today });
      const brief = buildRecoveryBrief(snapshot, state, { todayISO: today, trendDays: _trendDays });
      const host = document.createElement('div');
      host.innerHTML = readinessSummaryHTML(brief, today);
      const element = host.firstElementChild;
      const current = root.id === 'readinessDashboard' ? root : root.querySelector('#readinessDashboard');
      if (!element || !current) return;
      current.replaceWith(element);
      initInteractiveCharts(element);
      bindTrendButtons(element, getState, today);
      try { /** @type {HTMLElement|null} */ (element.querySelector(`[data-recovery-trend-days="${_trendDays}"]`))?.focus({ preventScroll: true }); } catch (_) { /* best effort */ }
    });
  });
}

export function renderRecoveryLoad(data, getState, getDays) {
  const section = qs('analytics-recovery');
  if (!section) return;
  const state = getState();
  const today = todayKey();
  const snapshot = buildReadinessSnapshot(state, { todayISO: today });
  const brief = buildRecoveryBrief(snapshot, state, { todayISO: today, trendDays: _trendDays });
  const load = buildHybridTrainingLoad(state, { todayISO: today });
  const rows = Array.isArray(brief.rows) ? brief.rows : [];
  const priorityRows = rows.filter((row) => row.priority === true);
  const exceptionRows = rows.filter((row) => row.priority !== true && row.exception === true);
  const visibleRows = [...priorityRows, ...exceptionRows];
  // Stale readings stay visible with their last-reading age instead of looking
  // absent; only genuinely empty profiles hide the usual-range rows.
  const hasAnySignal = brief.dataAvailability?.hasNonLoadSignal === true || brief.dataAvailability?.stale === true;
  const metricsHTML = visibleRows.length && hasAnySignal
    ? `<section class="rc-section" aria-labelledby="rcMetricsTitle">
        <div class="rc-section__head"><h2 class="rc-section__title" id="rcMetricsTitle">Your usual range</h2><button type="button" class="rc-link" data-action="open-analytics" data-context="recovery-metrics" data-parent-context="recovery" aria-label="Open all recovery metrics">All metrics${rows.length ? ` (${rows.length})` : ''} <span aria-hidden="true">›</span></button></div>
        <div class="rc-metrics" id="recoverySignalCards" role="group" aria-label="Recovery metrics compared with your usual range">
          ${visibleRows.map(metricRowHTML).join('')}
        </div>
      </section>`
    : '';
  const empty = emptyRecoveryHTML(brief);
  const todaySentence = brief.dataAvailability.hasNonLoadSignal && !brief.baselineBuilding
    ? (brief.decision?.sentence || brief.sentence) : '';
  const trainBlock = todaySentence
    ? `<section class="rc-section rc-today" id="recoveryToday" aria-labelledby="rcTodayTitle" data-decision-kind="${esc(brief.decision?.kind || '')}">
        <h2 class="rc-section__title" id="rcTodayTitle">For today’s training</h2>
        <p class="rc-today__text">${esc(todaySentence)}</p>
        ${brief.loadMissing ? '<p class="rc-today__note">Your training-load baseline is still building; readiness excludes load ratios until there is enough history.</p>' : ''}
        <button type="button" class="rc-btn" data-action="switch-tab" data-target="workout">Open Train</button>
      </section>`
    : '';
  section.innerHTML = `<div class="rc-page">
    <header class="rc-head">
      <div>
        <h1 class="rc-title">Recovery</h1>
        <p class="rc-sub">Today · ${esc(humanLongDay(today))}</p>
      </div>
    </header>
    ${readinessSummaryHTML(brief, today)}
    ${empty}
    ${trainBlock}
    ${metricsHTML}
    ${trainingLoadOverviewHTML(load)}
    <section class="rc-section rc-checkin" id="wellnessFormSection" aria-label="Daily wellness check-in"></section>
  </div>`;
  initInteractiveCharts(section);
  bindTrendButtons(section, getState, today);
  _renderWellnessForm(qs('wellnessFormSection'), getState, getDays, data);
}

// ---- Daily wellness check-in (preserved from W1/C2) ----------------------
function _renderWellnessForm(formParent, getState, getDays, data) {
  if (!formParent) return;
  let formEl = formParent.querySelector('.wellness-checkin-form');
  if (!formEl) {
    formEl = document.createElement('div');
    formEl.className = 'wellness-checkin-form';
    formParent.appendChild(formEl);
  }
  const today = todayKey();
  const existing = (getState().wellnessLog || []).find((entry) => entry.date === today) || null;
  let hasExisting = wellnessHasObservation(existing);
  let mode = hasExisting ? 'saved' : 'edit';
  let saving = false;
  let dirty = false;
  let lastEntry = hasExisting ? existing : null;

  const EXTRA_RATINGS = [
    { id: 'energy', label: 'Energy (1 = drained, 5 = full)' },
    { id: 'motivation', label: 'Motivation (1 = low, 5 = high)' },
    { id: 'perceivedRecovery', label: 'Perceived recovery (1 = poor, 5 = recovered)' },
  ];
  const valuesFor = (entry) => ({
    sleep: wellnessValuePresent(entry, 'sleep') ? String(wellnessSleepValue(entry.sleep)) : '',
    mood: wellnessRatingValue(entry?.mood),
    soreness: wellnessRatingValue(entry?.soreness),
    energy: wellnessValuePresent(entry, 'energy') ? wellnessRatingValue(entry.energy) : null,
    motivation: wellnessValuePresent(entry, 'motivation') ? wellnessRatingValue(entry.motivation) : null,
    perceivedRecovery: wellnessValuePresent(entry, 'perceivedRecovery') ? wellnessRatingValue(entry.perceivedRecovery) : null,
  });
  const summaryRows = (entry) => {
    const rows = [];
    if (wellnessValuePresent(entry, 'sleep')) rows.push({ label: 'Sleep', value: `${wellnessSleepValue(entry.sleep)} h` });
    if (wellnessValuePresent(entry, 'mood')) rows.push({ label: 'Mood', value: `${wellnessRatingValue(entry.mood)} / 5` });
    if (wellnessValuePresent(entry, 'soreness')) rows.push({ label: 'Soreness', value: `${wellnessRatingValue(entry.soreness)} / 5` });
    if (wellnessValuePresent(entry, 'energy')) rows.push({ label: 'Energy', value: `${wellnessRatingValue(entry.energy)} / 5` });
    if (wellnessValuePresent(entry, 'motivation')) rows.push({ label: 'Motivation', value: `${wellnessRatingValue(entry.motivation)} / 5` });
    if (wellnessValuePresent(entry, 'perceivedRecovery')) rows.push({ label: 'Perceived recovery', value: `${wellnessRatingValue(entry.perceivedRecovery)} / 5` });
    return rows;
  };
  const ratingBtns = (name, current) => Array.from({ length: 5 }, (_, index) => {
    const value = index + 1;
    const pressed = (current || 0) === value;
    return `<button type="button" class="rec-rating__btn" data-wellness="${name}" data-val="${value}" aria-pressed="${pressed}">${value}</button>`;
  }).join('');
  const statusText = () => {
    if (saving) return 'Saving check-in…';
    if (dirty) return 'Unsaved changes.';
    if (mode === 'edit') return hasExisting ? 'Editing today’s check-in.' : 'Not saved yet.';
    return 'Not saved yet.';
  };
  const savedHTML = (entry) => {
    const rows = summaryRows(entry);
    const sourceNote = (() => {
      if (!wellnessValuePresent(entry, 'sleep')) return '';
      const state = getState();
      const readings = healthSeries(state, 'sleepHours', { todayISO: today, days: 2 })
        .filter((row) => row && row.date === today && row.source !== 'self');
      const device = readings[readings.length - 1] || null;
      if (!device) return '';
      const checkin = Number(entry.sleep);
      const differs = Math.abs(Number(device.value) - checkin) >= 0.05;
      if (!differs && !device.conflicting) return '';
      const alternatives = Array.isArray(device.alternatives)
        ? device.alternatives.map((alt) => `${alt.sourceLabel || (alt.source === 'health-connect' ? 'Health Connect' : 'Garmin Connect')} ${Number(alt.value).toFixed(1)} h`).join(', ')
        : '';
      const deviceLabel = device.sourceLabel || (device.source === 'garmin' ? 'Garmin Connect' : 'Health Connect');
      return `Device sleep is preferred: ${deviceLabel} ${Number(device.value).toFixed(1)} h${alternatives ? ` · ${alternatives}` : ''}${device.conflicting ? ' (sources disagree)' : ''}. Recovery uses the device reading; your check-in is kept separately.`;
    })();
    return `<article class="rec-card rec-wellness rec-wellness--saved">
      <div class="rec-wellness__saved-head">
        <span class="rec-wellness__check" aria-hidden="true">✓</span>
        <div>
          <p class="rec-wellness__saved-title" role="status">Check-in saved for today</p>
          <p class="rec-wellness__saved-date">Today · ${escapeHtml(formatDayMonthShort(today))} · ${rows.length} observation${rows.length === 1 ? '' : 's'}</p>
        </div>
      </div>
      <dl class="rec-wellness__observations">
        ${rows.map((row) => `<div class="rec-wellness__observation"><dt>${escapeHtml(row.label)}</dt><dd>${escapeHtml(row.value)}</dd></div>`).join('')}
      </dl>
      ${sourceNote ? `<p class="rec-wellness__source-note" role="note">${escapeHtml(sourceNote)}</p>` : ''}
      <button type="button" class="rec-wellness__edit" id="wellnessEditBtn" aria-label="Edit today's wellness check-in">Edit check-in</button>
    </article>`;
  };
  const formHTML = (entry) => {
    const values = valuesFor(entry);
    const editing = hasExisting && mode === 'edit';
    return `<article class="rec-card rec-wellness" aria-busy="${saving ? 'true' : 'false'}">
      <p class="rec-wellness__hint">Record only what you observed. Leave anything else blank; 0 hours of sleep is a real entry.</p>
      <label class="rec-field">
        <span class="rec-field__label">Sleep last night (hours)</span>
        <input id="wellnessSleepInput" class="rec-input" type="number" min="0" max="12" step="0.5"
          value="${escapeHtml(values.sleep)}" placeholder="e.g. 7.5" inputmode="decimal"
          aria-invalid="false" aria-describedby="wellnessFormStatus" />
      </label>
      <div class="rec-field">
        <span class="rec-field__label" id="wellnessMoodLabel">Mood (1 = low, 5 = great)</span>
        <div class="rec-rating" id="wellnessMoodBtns" role="group" aria-labelledby="wellnessMoodLabel">${ratingBtns('mood', values.mood)}</div>
      </div>
      <div class="rec-field">
        <span class="rec-field__label" id="wellnessSorenessLabel">Muscle soreness (1 = none, 5 = very sore)</span>
        <div class="rec-rating" id="wellnessSorenessBtns" role="group" aria-labelledby="wellnessSorenessLabel">${ratingBtns('soreness', values.soreness)}</div>
      </div>
      <details class="rec-wellness__more">
        <summary>Optional readiness ratings</summary>
        ${EXTRA_RATINGS.map((item) => `<div class="rec-field">
          <span class="rec-field__label" id="wellness_${esc(item.id)}Label">${esc(item.label)}</span>
          <div class="rec-rating" id="wellness_${esc(item.id)}Btns" role="group" aria-labelledby="wellness_${esc(item.id)}Label">${ratingBtns(item.id, values[item.id])}</div>
        </div>`).join('')}
      </details>
      <div class="rec-wellness__actions">
        <button id="wellnessSaveBtn" class="btn-action-block btn-blue rec-save" type="button" ${saving ? 'disabled' : ''}>${saving ? 'Saving…' : (editing ? 'Save changes' : 'Save check-in')}</button>
        ${editing ? '<button type="button" class="rec-wellness__cancel" id="wellnessCancelBtn">Cancel</button>' : ''}
      </div>
      <p class="rec-wellness__status" id="wellnessFormStatus" role="status" aria-live="polite">${statusText()}</p>
    </article>`;
  };
  const setStatus = (text, tone = '') => {
    const el = qs('wellnessFormStatus');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('rec-wellness__status--error', tone === 'error');
  };
  const setFormBusy = (busy) => {
    const card = formEl.querySelector('.rec-wellness');
    card?.setAttribute('aria-busy', busy ? 'true' : 'false');
    formEl.querySelectorAll('input, button').forEach((el) => {
      if (el instanceof HTMLInputElement || el instanceof HTMLButtonElement) el.disabled = busy;
    });
    const saveBtn = qs('wellnessSaveBtn');
    if (saveBtn instanceof HTMLButtonElement) {
      saveBtn.disabled = busy;
      saveBtn.textContent = busy ? 'Saving…' : (hasExisting ? 'Save changes' : 'Save check-in');
    }
  };
  const markDirty = () => { dirty = true; setStatus('Unsaved changes.'); };
  const wireSaved = () => {
    qs('wellnessEditBtn')?.addEventListener('click', () => {
      mode = 'edit'; dirty = false; render();
      requestAnimationFrame(() => qs('wellnessSleepInput')?.focus());
    });
  };
  const wireForm = () => {
    const sleep = qs('wellnessSleepInput');
    sleep?.addEventListener('input', () => { sleep.setAttribute('aria-invalid', 'false'); markDirty(); });
    formEl.querySelectorAll('[data-wellness]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = /** @type {HTMLElement} */ (btn).dataset.wellness;
        formEl.querySelectorAll(`[data-wellness="${name}"]`).forEach((other) => {
          other.setAttribute('aria-pressed', other === btn ? 'true' : 'false');
        });
        markDirty();
      });
    });
    qs('wellnessCancelBtn')?.addEventListener('click', () => {
      mode = 'saved'; dirty = false; render();
      requestAnimationFrame(() => qs('wellnessEditBtn')?.focus());
    });
    qs('wellnessSaveBtn')?.addEventListener('click', async () => {
      if (saving || mode === 'saved') return;
      const state = getState();
      const sleepInput = /** @type {HTMLInputElement|null} */ (qs('wellnessSleepInput'));
      const rawSleep = String(sleepInput?.value ?? '').trim();
      const selectedMood = formEl.querySelector('[data-wellness="mood"][aria-pressed="true"]')?.getAttribute('data-val');
      const selectedSoreness = formEl.querySelector('[data-wellness="soreness"][aria-pressed="true"]')?.getAttribute('data-val');
      const selectedExtra = Object.fromEntries(EXTRA_RATINGS.map((item) => [
        item.id, formEl.querySelector(`[data-wellness="${item.id}"][aria-pressed="true"]`)?.getAttribute('data-val') ?? null,
      ]));
      const built = wellnessEntryFromInput({
        date: today,
        sleep: rawSleep === '' ? null : rawSleep,
        mood: selectedMood ?? null,
        soreness: selectedSoreness ?? null,
        ...selectedExtra,
      });
      if (!built.ok) {
        const reason = /** @type {any} */ (built).reason;
        const message = reason === 'sleep' ? 'Enter sleep between 0 and 12 hours.'
          : reason === 'empty' ? 'Record at least one observation before saving.'
            : 'That check-in value is not valid.';
        setStatus(message, 'error');
        if (reason === 'sleep' && sleep) sleep.setAttribute('aria-invalid', 'true');
        showToast(message, true);
        /** @type {HTMLElement|null} */ (sleep || qs('wellnessFormStatus'))?.focus();
        return;
      }
      saving = true; dirty = false; setFormBusy(true); setStatus('Saving check-in…');
      const prior = Array.isArray(state.wellnessLog) ? [...state.wellnessLog] : [];
      if (!state.wellnessLog) state.wellnessLog = [];
      const idx = state.wellnessLog.findIndex((entry) => entry.date === today);
      if (idx >= 0) state.wellnessLog[idx] = built.entry;
      else state.wellnessLog.push(built.entry);
      let saved = false;
      try { saved = await saveStateToLocalStorage(true); } catch (error) { console.warn('Wellness save failed:', error); }
      if (saved === false) {
        state.wellnessLog = prior; saving = false; setFormBusy(false);
        setStatus('Couldn’t save on this device. Your entries are still here — try again.', 'error');
        showToast('Check-in not saved on this device yet. Try again.', true);
        qs('wellnessSaveBtn')?.focus();
        return;
      }
      hasExisting = true; lastEntry = built.entry;
      const scrollY = window.scrollY;
      renderRecoveryLoad(data, getState, getDays);
      try { document.dispatchEvent(new CustomEvent('app:wellness-saved', { detail: { date: today, entry: built.entry } })); } catch (_) { /* no DOM */ }
      showToast('Check-in saved for today');
      requestAnimationFrame(() => {
        window.scrollTo(0, scrollY);
        qs('wellnessEditBtn')?.focus();
      });
    });
  };
  const render = () => {
    formEl.innerHTML = mode === 'saved' && lastEntry ? savedHTML(lastEntry) : formHTML(lastEntry);
    wireSaved(); wireForm();
  };
  render();
}
