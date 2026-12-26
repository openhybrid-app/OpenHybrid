// @ts-check
// =============================================================================
// INTERACTIVE CHART (js/analytics/charts/interactive-chart.js)
//
// One reusable, dependency-free SVG chart with touch/mouse scrubbing, a
// contextual floating value, previous-period overlay, PR markers, keyboard
// exploration, an accessible data table and an expandable full-screen mode.
//
// Builders call `interactiveChartHTML(config)` to get markup and then
// `initInteractiveCharts(container)` after inserting it into the DOM. Static
// markup already contains the latest point's compact inspection readout below
// the plot, so the chart itself stays unobstructed before interaction and
// tests/no-script inspection still see real evidence.
//
// Vertical scrolling is never hijacked: `touch-action: pan-y` lets the page pan
// and only horizontal/tap exploration selects a point (pointercancel ends a
// vertical gesture without calling preventDefault).
// =============================================================================
import { esc } from '../views/screen-kit.js';
import { computeChartGeometry, xLabelIndexes } from './chart-geometry.js';

let _chartSeq = 0;
/** @type {Map<string, any>} */
const REGISTRY = new Map();
/** @type {WeakMap<Element, any>} */
const BOUND = new WeakMap();

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function actionHTML(action) {
  if (!action) return '';
  const attrs = [`data-action="${esc(action.action)}"`];
  if (action.activityId) attrs.push(`data-activity-id="${esc(action.activityId)}"`);
  if (action.date) attrs.push(`data-date="${esc(action.date)}"`);
  if (action.context) attrs.push(`data-context="${esc(action.context)}"`);
  if (action.entity) attrs.push(`data-entity="${esc(action.entity)}"`);
  if (action.entityName) attrs.push(`data-entity-name="${esc(action.entityName)}"`);
  if (action.parentContext) attrs.push(`data-parent-context="${esc(action.parentContext)}"`);
  if (action.target) attrs.push(`data-target="${esc(action.target)}"`);
  const label = action.label || 'Open';
  const aria = action.ariaLabel ? ` aria-label="${esc(action.ariaLabel)}"` : '';
  return `<button type="button" class="ichart__action" ${attrs.join(' ')}${aria}>${esc(label)} <span aria-hidden="true">→</span></button>`;
}

/** Compact inspection readout for one selected point (rendered below the plot). */
function tooltipHTML(point) {
  const meta = [point.contextText, point.previousText, point.deltaText].filter(Boolean)
    .map((line) => `<span class="ichart__tip-line">${esc(line)}</span>`).join('');
  return `<div class="ichart__inspect-main">
      <span class="ichart__tip-title">${esc(point.fullLabel || point.label || '')}</span>
      <strong class="ichart__tip-value">${esc(point.valueText || '')}</strong>
      ${point.pr ? `<span class="ichart__tip-pr">${esc(point.pr)}</span>` : ''}
    </div>
    ${meta ? `<div class="ichart__tip-meta">${meta}</div>` : ''}
    ${actionHTML(point.action)}`;
}

function liveText(point) {
  return [point.fullLabel || point.label, point.valueText, point.contextText, point.previousText, point.deltaText, point.pr]
    .filter(Boolean).join('. ');
}


function formatRailMeta(marker) {
  if (!marker) return '';
  if (marker.railMeta) return String(marker.railMeta);
  const x = Number(marker.xValue);
  if (!Number.isFinite(x)) return '';
  const total = Math.max(0, Math.round(x));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

/**
 * @param {{
 *   width?: number,
 *   height?: number,
 *   padding?: { top?: number, right?: number, bottom?: number, left?: number },
 *   zeroBaseline?: boolean,
 *   xValues?: number[],
 *   gapBefore?: boolean[],
 *   linear?: boolean,
 *   allowNegative?: boolean,
 *   yDomain?: { min: number, max: number } | [number, number],
 *   extraValues?: number[],
 *   band?: { low: number, high: number, className?: string },
 *   recordedIndexes?: number[],
 *   referenceLines?: Array<{ value: number, label?: string, className?: string }>,
 *   markers?: Array<{ xValue?: number, index?: number, kind?: string, label?: string, selectable?: boolean, markerTitle?: string, markerRailLabel?: string, railMeta?: string, detailLines?: string[], pointIndex?: number|null }>,
 *   dotRadius?: number,
 *   pointMarkers?: 'all' | 'none',
 *   denseSeries?: boolean,
 *   metric?: string,
 *   values: number[],
 *   previousValues?: number[],
 *   points: Array<{
 *     label: string, fullLabel?: string, value: number, valueText: string,
 *     previousText?: string, deltaText?: string, pr?: string,
 *     action?: { action: string, label?: string, activityId?: string, date?: string, context?: string, entity?: string, entityName?: string, parentContext?: string, target?: string, ariaLabel?: string },
 *   }>,
 *   yFormat: (value: number) => string,
 *   title: string,
 *   subtitle?: string,
 *   ariaLabel?: string,
 *   xLabelIndexes?: number[],
 *   showPrevious?: boolean,
 *   initialIndex?: number,
 *   gradientId?: string,
 *   chartClass?: string,
 *   plotClass?: string,
 *   svgClass?: string,
 *   lineClass?: string,
 *   areaClass?: string,
 *   areaStyle?: string,
 *   previousClass?: string,
 *   dotClass?: string,
 *   activeDotClass?: string,
 *   markerClass?: string,
 *   markerShape?: 'diamond' | 'circle',
 *   pointAttr?: string,
 *   dataSummary?: string,
 *   dataColumns?: string[],
 *   dataRows?: Array<Array<string>>,
 *   showExpand?: boolean,
 *   hideTitle?: boolean,
 *   hint?: string,
 *   keyboardHint?: string,
 *   emptyText?: string,
 * }} config
 * @returns {string}
 */
export function interactiveChartHTML(config) {
  const id = `ichart${++_chartSeq}`;
  const width = Number(config.width) || 360;
  const height = Number(config.height) || 210;
  const points = Array.isArray(config.points) ? config.points : [];
  const values = Array.isArray(config.values) ? config.values : points.map((point) => Number(point.value) || 0);
  const previousValues = Array.isArray(config.previousValues) ? config.previousValues : [];
  const showPrevious = config.showPrevious !== false && previousValues.some((value) => Number(value) > 0);
  const geometry = computeChartGeometry({
    values,
    previousValues: showPrevious ? previousValues : [],
    width,
    height,
    padding: config.padding,
    zeroBaseline: config.zeroBaseline,
    xValues: config.xValues,
    gapBefore: config.gapBefore,
    linear: config.linear,
    allowNegative: config.allowNegative,
    yDomain: config.yDomain,
    extraValues: config.extraValues,
  });
  const gradientId = config.gradientId || `${id}Grad`;
  const xIndexes = Array.isArray(config.xLabelIndexes) ? config.xLabelIndexes.filter((i) => Number.isInteger(i) && i >= 0 && i < points.length) : xLabelIndexes(points.length, points.length <= 7 ? 7 : 4, points.length > 20 ? 4 : 1);
  const requestedInitial = Number.isInteger(config.initialIndex) ? Number(config.initialIndex) : points.length - 1;
  const initialIndex = clamp(requestedInitial, 0, Math.max(0, points.length - 1));
  const initialPoint = points[initialIndex] || { label: '', valueText: '' };
  const initialCoord = geometry.points[initialIndex] || { x: width / 2, y: height / 2 };

  const clampX = (value) => Math.max(geometry.plotLeft, Math.min(geometry.plotRight, value));
  const yTicks = geometry.yTicks.map((tick) => `
    <line x1="${geometry.plotLeft}" y1="${tick.y.toFixed(1)}" x2="${geometry.plotRight}" y2="${tick.y.toFixed(1)}" class="ichart__grid"></line>
    <text x="${geometry.plotLeft - 7}" y="${(tick.y + 3.5).toFixed(1)}" text-anchor="end" class="ichart__y">${esc(config.yFormat(tick.value))}</text>`).join('');

  const xLabels = xIndexes.map((index) => {
    const point = geometry.points[index];
    if (!point) return '';
    const anchor = index === 0 ? 'start' : index === geometry.points.length - 1 ? 'end' : 'middle';
    return `<text x="${point.x.toFixed(1)}" y="${height - 8}" text-anchor="${anchor}" class="ichart__x">${esc(points[index]?.label || '')}</text>`;
  }).join('');

  const bandMarkup = config.band
    && Number.isFinite(Number(config.band.low)) && Number.isFinite(Number(config.band.high))
    ? `<rect class="ichart__band ${config.band.className || ''}" x="${geometry.plotLeft}" y="${geometry.yFor(Number(config.band.high)).toFixed(1)}" width="${geometry.innerWidth.toFixed(1)}" height="${Math.max(1, geometry.yFor(Number(config.band.low)) - geometry.yFor(Number(config.band.high))).toFixed(1)}" aria-hidden="true"></rect>`
    : '';
  const previousMarkup = showPrevious && geometry.previousPath
    ? `<path d="${geometry.previousPath}" class="ichart__previous ${config.previousClass || ''}" aria-hidden="true"></path>` : '';
  const areaMarkup = geometry.areaPath
    ? `<path d="${geometry.areaPath}" class="ichart__area ${config.areaClass || ''}"${config.areaStyle ? ` style="${esc(config.areaStyle)}"` : ` fill="url(#${gradientId})"`}></path>` : '';
  const lineMarkup = geometry.linePath
    ? `<path d="${geometry.linePath}" class="ichart__line ${config.lineClass || ''}"></path>` : '';
  const referenceMarkup = Array.isArray(config.referenceLines)
    ? config.referenceLines.filter((line) => Number.isFinite(Number(line?.value))).map((line) => {
      const y = geometry.yFor(Number(line.value));
      const refLabel = line.label ? `<text x="${geometry.plotRight - 2}" y="${Math.max(geometry.plotTop + 9, y - 4).toFixed(1)}" text-anchor="end" class="ichart__ref-label">${esc(line.label)}</text>` : '';
      return `<line x1="${geometry.plotLeft}" y1="${y.toFixed(1)}" x2="${geometry.plotRight}" y2="${y.toFixed(1)}" class="ichart__ref ${esc(line.className || '')}" aria-hidden="true"></line>${refLabel}`;
    }).join('')
    : '';
  const eventMarkers = Array.isArray(config.markers)
    ? config.markers.filter((marker) => marker && (Number.isFinite(Number(marker.xValue)) || marker.index != null)).map((marker) => {
      const x = clampX(marker.index != null && geometry.points[marker.index]
        ? geometry.points[marker.index].x
        : geometry.xFor(Number(marker.xValue)));
      if (!Number.isFinite(x)) return '';
      return `<line x1="${x.toFixed(1)}" y1="${geometry.plotTop}" x2="${x.toFixed(1)}" y2="${geometry.plotBottom}" class="ichart__event-marker ichart__event-marker--${esc(marker.kind || 'lap')}" aria-hidden="true">${marker.label ? `<title>${esc(marker.label)}</title>` : ''}</line>`;
    }).join('')
    : '';
  const selectableMarkers = Array.isArray(config.markers)
    ? config.markers.map((marker, index) => ({ marker, index }))
      .filter(({ marker }) => marker && marker.selectable && marker.markerTitle)
    : [];
  const markerRail = selectableMarkers.length
    ? `<div class="ichart__marker-rail" role="group" aria-label="Chart markers">${selectableMarkers.map(({ marker, index }) => {
      const title = marker.markerTitle || marker.label || 'Marker';
      const short = marker.markerRailLabel || title;
      return `<button type="button" class="ichart__marker-chip" data-ichart-marker="${index}" aria-pressed="false" title="${esc(title)}"><span>${esc(short)}</span><small>${esc(formatRailMeta(marker))}</small></button>`;
    }).join('')}</div>
    <div class="ichart__marker-detail" hidden aria-live="polite"></div>`
    : '';
  // Dense time-series charts (activity detail) suppress persistent per-point
  // dots and rely on the clean line, subtle area fill and the focused active
  // marker during inspection. Existing Progress charts keep their dots because
  // they are sparse period series and rely on the default `all` behaviour.
  const showPointMarkers = config.pointMarkers !== 'none';
  const denseSeries = config.denseSeries === true;
  const recordedSet = new Set(Array.isArray(config.recordedIndexes) ? config.recordedIndexes : []);
  const dotsMarkup = geometry.points.map((point, index) => {
    const pr = points[index]?.pr;
    const isMissing = point.missing || points[index]?.value == null;
    if (isMissing) return '';
    const marker = pr && config.markerShape === 'diamond'
      ? `<path d="M ${point.x.toFixed(1)} ${(point.y - 7).toFixed(1)} l 4 4 l -4 4 l -4 -4 Z" class="ichart__marker ${config.markerClass || ''}" aria-hidden="true"></path>`
      : pr ? `<circle cx="${point.x.toFixed(1)}" cy="${(point.y - 6).toFixed(1)}" r="3.2" class="ichart__marker ${config.markerClass || ''}" aria-hidden="true"></circle>` : '';
    if (!showPointMarkers) return marker;
    return `<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="${config.dotRadius || 3.2}" class="ichart__dot ${config.dotClass || ''}${recordedSet.has(index) ? ' is-recorded' : ''}" data-index="${index}"${config.pointAttr ? ` ${config.pointAttr}` : ''}></circle>${marker}`;
  }).join('');

  const clampPoint = (point) => ({
    x: clampX(point.x),
    y: Math.max(geometry.plotTop, Math.min(geometry.plotBottom, point.y)),
  });
  const cursorCoord = clampPoint(initialCoord);
  const cursorMarkup = `<line class="ichart__cursor" x1="${cursorCoord.x.toFixed(1)}" y1="${geometry.plotTop}" x2="${cursorCoord.x.toFixed(1)}" y2="${geometry.plotBottom}" aria-hidden="true"></line>
    <circle class="ichart__active ${config.activeDotClass || ''}" cx="${cursorCoord.x.toFixed(1)}" cy="${cursorCoord.y.toFixed(1)}" r="5.4" aria-hidden="true"></circle>`;

  const dataColumns = Array.isArray(config.dataColumns) ? config.dataColumns : [];
  const dataRows = Array.isArray(config.dataRows) ? config.dataRows : [];
  const dataTable = dataColumns.length ? `<details class="pg2-data chart-data">
    <summary>${esc(config.dataSummary || 'Show chart data')}</summary>
    <div class="chart-data__wrap">
      <table class="chart-data__table">
        <caption class="sr-only">${esc(config.title || config.ariaLabel || 'Chart data')}</caption>
        <thead><tr>${dataColumns.map((column) => `<th scope="col">${esc(column)}</th>`).join('')}</tr></thead>
        <tbody>${dataRows.map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
    </div>
  </details>` : '';

  const wrapped = geometry.points.length > 0 && points.length > 0;
  const empty = config.emptyText
    ? `<p class="ichart__empty">${esc(config.emptyText)}</p>` : '';
  const expandable = config.showExpand !== false;
  const label = config.ariaLabel || config.title || 'Chart';
  const subtitle = config.subtitle ? `<p class="ichart__sub">${esc(config.subtitle)}</p>` : '';

  REGISTRY.set(id, {
    id,
    width,
    height,
    geometry,
    points,
    tooltipHTML: points.map((point) => tooltipHTML(point)),
    liveText: points.map((point) => liveText(point)),
    initialIndex,
    expandable,
    title: config.title || label,
    markers: Array.isArray(config.markers) ? config.markers : [],
    markerDetail: Object.fromEntries(selectableMarkers.map(({ marker, index }) => [String(index), {
      title: marker.markerTitle || marker.label || 'Marker',
      lines: Array.isArray(marker.detailLines) ? marker.detailLines.map((line) => String(line)) : [],
      pointIndex: Number.isInteger(marker.pointIndex) ? marker.pointIndex : null,
    }])),
  });

  const copyHTML = config.hideTitle
    ? ''
    : `<div class="ichart__copy">
        <span class="ichart__title">${esc(config.title || '')}</span>
        ${subtitle}
      </div>`;
  const svgClass = config.svgClass === undefined ? 'ichart__svg' : config.svgClass;
  const chartClasses = ['ichart', config.chartClass || '', denseSeries ? 'ichart--dense' : ''].filter(Boolean).join(' ');
  const metricAttr = config.metric ? ` data-chart-metric="${esc(config.metric)}"` : '';
  return `<div class="${chartClasses}" data-ichart="${id}"${metricAttr}>
    <div class="ichart__head${config.hideTitle ? ' ichart__head--bare' : ''}">
      ${copyHTML}
      ${expandable ? `<button type="button" class="ichart__expand" data-ichart-expand aria-expanded="false" aria-label="Expand chart" title="Expand chart">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M21 16v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>` : ''}
    </div>
    <div class="ichart__plot ${config.plotClass || ''}" role="group" tabindex="0"
      aria-label="${esc(`${label}. ${config.hint || 'Interactive chart'}. Use left and right arrow keys to inspect points; the data table below lists every value.`)}"
      data-selected-index="${initialIndex}">
      <svg class="${svgClass}" viewBox="0 0 ${width} ${height}" ${config.svgClass === 'pg2-chart__svg' ? 'role="img" aria-label="' + esc(label) + '"' : 'aria-hidden="true"'} focusable="false">
        <defs>
          <linearGradient id="${esc(gradientId)}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" class="ichart__stop-top"></stop>
            <stop offset="100%" class="ichart__stop-bottom"></stop>
          </linearGradient>
          <clipPath id="${esc(id)}Clip" clipPathUnits="userSpaceOnUse">
            <rect x="${geometry.plotLeft}" y="${geometry.plotTop}" width="${geometry.innerWidth}" height="${geometry.innerHeight}"></rect>
          </clipPath>
        </defs>
        ${yTicks}
        <g clip-path="url(#${esc(id)}Clip)">
          ${bandMarkup}
          ${previousMarkup}
          ${referenceMarkup}
          ${areaMarkup}
          ${lineMarkup}
          ${eventMarkers}
          ${dotsMarkup}
          ${cursorMarkup}
        </g>
        ${xLabels}
      </svg>
      ${wrapped ? '' : empty}
    </div>
    <div class="ichart__tip" aria-label="Selected chart point">${tooltipHTML(initialPoint)}</div>
    <p class="ichart__live sr-only" aria-live="polite"></p>
    <p class="ichart__hint">
      <span class="ichart__hint-pointer">${esc(config.hint || 'Tap or drag across the chart to inspect a period.')}</span>
      ${config.keyboardHint === '' ? '' : `<span class="ichart__hint-keys">${esc(config.keyboardHint || '← → arrow keys move the selection.')}</span>`}
    </p>
    ${markerRail}
    ${dataTable}
    <button type="button" class="ichart__close" data-ichart-close aria-label="Close expanded chart">Close chart</button>
  </div>`;
}

const EXPANDED_FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

function bindChart(wrapper, cfg) {
  const plot = /** @type {HTMLElement|null} */ (wrapper.querySelector('.ichart__plot'));
  const tip = /** @type {HTMLElement|null} */ (wrapper.querySelector('.ichart__tip'));
  const live = /** @type {HTMLElement|null} */ (wrapper.querySelector('.ichart__live'));
  const cursor = /** @type {SVGLineElement|null} */ (wrapper.querySelector('.ichart__cursor'));
  const active = /** @type {SVGCircleElement|null} */ (wrapper.querySelector('.ichart__active'));
  const expandBtn = /** @type {HTMLButtonElement|null} */ (wrapper.querySelector('[data-ichart-expand]'));
  const closeBtn = /** @type {HTMLButtonElement|null} */ (wrapper.querySelector('[data-ichart-close]'));
  const dots = [...wrapper.querySelectorAll('.ichart__dot')];
  const markerButtons = [...wrapper.querySelectorAll('[data-ichart-marker]')];
  const markerDetail = /** @type {HTMLElement|null} */ (wrapper.querySelector('.ichart__marker-detail'));
  if (!plot || !tip || !cfg.geometry.points.length || !cfg.points.length) return;

  const state = {
    index: cfg.initialIndex,
    activeMarker: null,
    dragging: false,
    pointerId: null,
    expanded: false,
    backdrop: null,
    placeholder: null,
    savedParent: null,
    savedNext: null,
  };

  const setActiveMarker = (markerIndex) => {
    const detail = markerIndex == null ? null : cfg.markerDetail?.[String(markerIndex)] || null;
    state.activeMarker = detail ? markerIndex : null;
    markerButtons.forEach((button) => {
      const on = detail != null && button.getAttribute('data-ichart-marker') === String(markerIndex);
      button.classList.toggle('is-active', on);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (!markerDetail) return;
    if (!detail) {
      markerDetail.hidden = true;
      markerDetail.innerHTML = '';
      return;
    }
    markerDetail.hidden = false;
    markerDetail.innerHTML = `<strong class="ichart__marker-detail-title">${esc(detail.title)}</strong>${detail.lines.length ? `<ul class="ichart__marker-detail-lines">${detail.lines.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}`;
  };

  const nearestMarkerForPoint = (pointIndex) => {
    if (!cfg.markerDetail) return null;
    let bestIndex = null;
    let bestDistance = Infinity;
    const point = cfg.points[pointIndex];
    for (const [key, detail] of Object.entries(cfg.markerDetail)) {
      if (detail.pointIndex == null || detail.pointIndex !== pointIndex) continue;
      const marker = Array.isArray(cfg.markers) ? cfg.markers[Number(key)] : null;
      const distance = point && marker && Number.isFinite(Number(marker.xValue))
        ? Math.abs(Number(marker.xValue) - Number(point.x ?? point.label ?? 0))
        : 0;
      if (distance < bestDistance) { bestDistance = distance; bestIndex = Number(key); }
    }
    return bestIndex;
  };

  const clampCoord = (coord) => ({
    x: Math.max(cfg.geometry.plotLeft, Math.min(cfg.geometry.plotRight, coord.x)),
    y: Math.max(cfg.geometry.plotTop, Math.min(cfg.geometry.plotBottom, coord.y)),
  });
  const select = (index, { announce = true, preserveMarker = false } = {}) => {
    const next = clamp(Number(index) || 0, 0, cfg.points.length - 1);
    state.index = next;
    const coord = clampCoord(cfg.geometry.points[next]);
    plot.dataset.selectedIndex = String(next);
    if (cursor) {
      cursor.setAttribute('x1', coord.x.toFixed(1));
      cursor.setAttribute('x2', coord.x.toFixed(1));
    }
    if (active) {
      active.setAttribute('cx', coord.x.toFixed(1));
      active.setAttribute('cy', coord.y.toFixed(1));
    }
    dots.forEach((dot, dotIndex) => {
      dot.classList.toggle('is-selected', dotIndex === next);
      dot.classList.toggle('is-pr', Boolean(cfg.points[dotIndex]?.pr));
    });
    tip.innerHTML = cfg.tooltipHTML[next] || '';
    if (!preserveMarker) setActiveMarker(nearestMarkerForPoint(next));
    if (live && announce) live.textContent = cfg.liveText[next] || '';
    try {
      if (typeof CustomEvent === 'function') {
        plot.dispatchEvent(new CustomEvent('ichart:select', {
          bubbles: true,
          detail: { index: next, x: cfg.points[next]?.x ?? null },
        }));
      }
    } catch { /* event sync is progressive enhancement */ }
  };

  markerButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const markerIndex = button.getAttribute('data-ichart-marker');
      const detail = cfg.markerDetail?.[String(markerIndex)];
      if (!detail) return;
      setActiveMarker(Number(markerIndex));
      if (Number.isInteger(detail.pointIndex) && detail.pointIndex >= 0 && detail.pointIndex < cfg.points.length) {
        select(detail.pointIndex, { preserveMarker: true });
      }
      const live = wrapper.querySelector('.ichart__live');
      if (live) live.textContent = `${detail.title}. ${detail.lines.join('. ')}`;
    });
  });

  const selectFromClientX = (clientX) => {
    const rect = plot.getBoundingClientRect();
    if (!(rect.width > 0)) return;
    const svgX = ((clientX - rect.left) / rect.width) * cfg.width;
    let nearest = 0;
    let best = Infinity;
    cfg.geometry.points.forEach((point, index) => {
      const distance = Math.abs(point.x - svgX);
      if (distance < best) { best = distance; nearest = index; }
    });
    if (nearest !== state.index) select(nearest);
  };

  plot.addEventListener('pointerdown', (event) => {
    const target = /** @type {Element} */ (event.target);
    if (target.closest('button') || target.closest('a')) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    state.dragging = true;
    state.pointerId = event.pointerId;
    plot.classList.add('is-scrubbing');
    selectFromClientX(event.clientX);
  });
  const onPointerMove = (event) => {
    if (!state.dragging || event.pointerId !== state.pointerId) return;
    selectFromClientX(event.clientX);
  };
  const endDrag = (event) => {
    if (!state.dragging || (event && event.pointerId !== state.pointerId)) return;
    state.dragging = false;
    state.pointerId = null;
    plot.classList.remove('is-scrubbing');
  };
  const win = typeof window !== 'undefined' ? window : null;
  win?.addEventListener('pointermove', onPointerMove, { passive: true });
  win?.addEventListener('pointerup', endDrag, { passive: true });
  win?.addEventListener('pointercancel', endDrag, { passive: true });

  plot.addEventListener('keydown', (event) => {
    let next = state.index;
    if (event.key === 'ArrowLeft') next = state.index - 1;
    else if (event.key === 'ArrowRight') next = state.index + 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = cfg.points.length - 1;
    else if (event.key === 'Enter' || event.key === ' ') {
      const action = /** @type {HTMLButtonElement|null} */ (tip.querySelector('.ichart__action'));
      if (action) {
        event.preventDefault();
        action.click();
      }
      return;
    } else return;
    event.preventDefault();
    select(next);
  });

  const collapse = () => {
    if (!state.expanded) return;
    state.expanded = false;
    wrapper.classList.remove('is-expanded');
    wrapper.removeAttribute('role');
    wrapper.removeAttribute('aria-modal');
    wrapper.removeAttribute('aria-label');
    if (state.backdrop) { state.backdrop.remove(); state.backdrop = null; }
    document.body.classList.remove('ichart-expanded-lock');
    document.removeEventListener('keydown', onExpandedKeyDown, true);
    if (expandBtn) {
      expandBtn.setAttribute('aria-expanded', 'false');
      expandBtn.setAttribute('aria-label', 'Expand chart');
    }
    if (state.savedParent) {
      if (state.savedNext && state.savedNext.parentNode === state.savedParent) {
        state.savedParent.insertBefore(wrapper, state.savedNext);
      } else {
        state.savedParent.appendChild(wrapper);
      }
    }
    if (state.placeholder?.remove) state.placeholder.remove();
    state.placeholder = null;
    state.savedParent = null;
    state.savedNext = null;
    if (expandBtn) {
      try { expandBtn.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
  };

  const onExpandedKeyDown = (event) => {
    if (!state.expanded) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      collapse();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = [...wrapper.querySelectorAll(EXPANDED_FOCUSABLE)].filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    if (!items.length) { event.preventDefault(); return; }
    const first = /** @type {HTMLElement} */ (items[0]);
    const last = /** @type {HTMLElement} */ (items[items.length - 1]);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  const expand = () => {
    if (state.expanded) return;
    state.expanded = true;
    state.savedParent = wrapper.parentNode;
    state.savedNext = wrapper.nextSibling;
    state.placeholder = document.createComment('ichart-expanded');
    if (state.savedParent) state.savedParent.insertBefore(state.placeholder, wrapper);
    const backdrop = document.createElement('div');
    backdrop.className = 'ichart-backdrop';
    backdrop.setAttribute('aria-hidden', 'true');
    backdrop.addEventListener('click', collapse);
    document.body.appendChild(backdrop);
    state.backdrop = backdrop;
    document.body.appendChild(wrapper);
    wrapper.classList.add('is-expanded');
    wrapper.setAttribute('role', 'dialog');
    wrapper.setAttribute('aria-modal', 'true');
    wrapper.setAttribute('aria-label', cfg.title || 'Expanded chart');
    document.body.classList.add('ichart-expanded-lock');
    document.addEventListener('keydown', onExpandedKeyDown, true);
    if (expandBtn) {
      expandBtn.setAttribute('aria-expanded', 'true');
      expandBtn.setAttribute('aria-label', 'Close expanded chart');
    }
    if (closeBtn) {
      try { closeBtn.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
  };

  expandBtn?.addEventListener('click', () => {
    if (state.expanded) collapse(); else expand();
  });
  closeBtn?.addEventListener('click', collapse);

  // Any navigation action from the inspection readout or table collapses the
  // full-screen layer before the app router moves to another screen.
  wrapper.addEventListener('click', (event) => {
    const target = /** @type {Element} */ (event.target);
    if (target.closest('[data-action]') && state.expanded) collapse();
  }, true);

  select(state.index, { announce: false, preserveMarker: true });
  const selectByX = (xValue) => {
    if (!cfg.geometry.points.length) return;
    let nearest = 0;
    let best = Infinity;
    const targetX = cfg.geometry.useXValues ? cfg.geometry.xFor(Number(xValue)) : Number(xValue);
    cfg.geometry.points.forEach((point, index) => {
      const distance = Math.abs(point.x - targetX);
      if (distance < best) { best = distance; nearest = index; }
    });
    select(nearest);
  };
  BOUND.set(wrapper, { select, selectByX, collapse, state });
}

/**
 * Bind every chart inside `root` (or the document) once. Safe to call after
 * every render; already-bound charts are skipped.
 * @param {ParentNode|Element|null|undefined} root
 */
export function initInteractiveCharts(root) {
  if (typeof document === 'undefined') return;
  const scope = /** @type {any} */ (root && /** @type {any} */ (root).querySelectorAll ? root : document);
  const nodes = [];
  if (scope.matches?.('[data-ichart]')) nodes.push(scope);
  nodes.push(...scope.querySelectorAll('[data-ichart]'));
  for (const node of nodes) {
    if (BOUND.has(node)) continue;
    const id = node.getAttribute('data-ichart');
    if (!id) continue;
    const cfg = REGISTRY.get(id);
    if (!cfg) continue;
    try {
      bindChart(/** @type {HTMLElement} */ (node), cfg);
    } catch { /* static markup and data table remain usable */ }
    REGISTRY.delete(id);
  }
}

/** Select the nearest point to an elapsed/time x value in a bound chart. */
export function selectInteractiveChartX(root, xValue) {
  if (typeof document === 'undefined') return false;
  const scope = root && root.querySelectorAll ? root : document;
  const nodes = scope.matches?.('[data-ichart]') ? [scope] : [...scope.querySelectorAll('[data-ichart]')];
  for (const node of nodes) {
    const bound = BOUND.get(node);
    if (bound?.selectByX) { bound.selectByX(xValue); return true; }
  }
  return false;
}

/** Test/debug helper: number of charts built but not yet initialised. */
export function pendingInteractiveCharts() {
  return REGISTRY.size;
}
