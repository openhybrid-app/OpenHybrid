// @ts-check
// =============================================================================
// INTERACTIVE BAR CHART (js/analytics/charts/bar-chart.js)
//
// Dependency-free grouped/stack-free bar chart with visible y-axis ticks,
// selectable data points, keyboard exploration, a live inspection readout and
// an accessible data table. Bars never stack incompatible dimensions side by
// side within one column — each series is its own bar.
// =============================================================================
import { esc } from '../views/screen-kit.js';

function niceMax(value) {
  const n = Number(value) || 0;
  if (!(n > 0)) return 1;
  const exp = Math.floor(Math.log10(n));
  const mag = 10 ** exp;
  const f = n / mag;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * mag;
}

/**
 * @param {any} config
 * @returns {string}
 */
export function interactiveBarChartHTML(config) {
  const id = `ibar${++interactiveBarChartHTML._seq}`;
  const points = Array.isArray(config.points) ? config.points : [];
  const series = Array.isArray(config.series) ? config.series : [];
  if (!points.length) return config.emptyText ? `<p class="ichart__empty">${esc(config.emptyText)}</p>` : '';
  const rawMax = Math.max(0, ...points.flatMap((point) => series.map((item) => Number(point.values?.[item.id]) || 0)));
  const max = config.maxValue && config.maxValue > 0 ? niceMax(config.maxValue) : niceMax(rawMax);
  const ticks = [max, max / 2, 0];
  const initial = Number.isInteger(config.initialIndex)
    ? Math.max(0, Math.min(points.length - 1, config.initialIndex))
    : points.length - 1;
  const yFormat = config.yFormat || ((value) => String(Math.round(value)));
  const columns = series.map((item) => item.label);
  const tableRows = points.map((point) => [
    point.fullLabel || point.label,
    ...series.map((item) => point.valueText?.[item.id] || `${Math.round(Number(point.values?.[item.id]) || 0)} ${config.unit || ''}`.trim()),
  ]);
  const selected = points[initial];
  const readout = (point, index) => {
    const lines = Array.isArray(point.detailLines) ? point.detailLines : [];
    return `<div class="ibar__readout-item" data-ibar-readout="${index}"${index === initial ? '' : ' hidden'}>
      <div class="ibar__readout-head"><span>${esc(point.fullLabel || point.label)}</span>${point.badge ? `<em>${esc(point.badge)}</em>` : ''}</div>
      <div class="ibar__readout-values">${series.map((item) => `<span><i class="ibar__swatch ibar__swatch--${esc(item.id)}" aria-hidden="true"></i><strong>${esc(point.valueText?.[item.id] || `${Math.round(Number(point.values?.[item.id]) || 0)} ${config.unit || ''}`.trim())}</strong> ${esc(item.label)}</span>`).join('')}</div>
      ${lines.length ? `<p class="ibar__readout-meta">${esc(lines.join(' · '))}</p>` : ''}
    </div>`;
  };
  const aria = config.ariaLabel || config.title || 'Bar chart';
  return `<div class="ibar" data-ibar="${id}" data-interactive-bar>
    ${config.hideTitle ? '' : `<div class="ibar__copy"><span class="ibar__title">${esc(config.title || '')}</span>${config.subtitle ? `<span class="ibar__sub">${esc(config.subtitle)}</span>` : ''}</div>`}
    <div class="ibar__plot" role="group" tabindex="0" aria-label="${esc(`${aria}. Use left and right arrow keys to inspect points; the data table below lists every value.`)}" data-selected-index="${initial}">
      <div class="ibar__axis" aria-hidden="true">
        ${ticks.map((tick) => `<span style="bottom:${((tick / max) * 100).toFixed(1)}%">${esc(yFormat(tick))}</span>`).join('')}
      </div>
      <div class="ibar__grid" aria-hidden="true">
        ${ticks.map((tick) => `<i style="bottom:${((tick / max) * 100).toFixed(1)}%"></i>`).join('')}
      </div>
      <div class="ibar__cols" style="--ibar-cols:${points.length}">
        ${points.map((point, index) => {
          const parts = series.map((item) => {
            const value = Number(point.values?.[item.id]) || 0;
            const height = value > 0 ? Math.max(1.5, (value / max) * 100) : 0;
            return `<i class="ibar__bar ibar__bar--${esc(item.id)}${item.className ? ` ${esc(item.className)}` : ''}" style="height:${height.toFixed(1)}%"></i>`;
          }).join('');
          return `<button type="button" class="ibar__point${index === initial ? ' is-selected' : ''}" data-ibar-index="${index}" aria-pressed="${index === initial}" aria-label="${esc(`${point.fullLabel || point.label}: ${series.map((item) => `${item.label} ${point.valueText?.[item.id] || Math.round(Number(point.values?.[item.id]) || 0)}`).join(', ')}`)}">
            <span class="ibar__bars${series.length === 1 ? ' ibar__bars--single' : ''}">${parts}</span>
            <span class="ibar__label">${esc(point.label)}</span>
          </button>`;
        }).join('')}
      </div>
    </div>
    <div class="ibar__readout" aria-live="polite">
      ${points.map((point, index) => readout(point, index)).join('')}
    </div>
    ${series.length > 1 || config.legend !== false ? `<div class="ibar__legend">${series.map((item) => `<span><i class="ibar__swatch ibar__swatch--${esc(item.id)}" aria-hidden="true"></i>${esc(item.note || item.label)}</span>`).join('')}</div>` : ''}
    ${Array.isArray(config.dataRows) || tableRows.length ? `<details class="pg2-data chart-data ibar__table">
      <summary>${esc(config.dataSummary || 'Show chart data')}</summary>
      <div class="chart-data__wrap">
        <table class="chart-data__table">
          <caption class="sr-only">${esc(config.title || aria)}</caption>
          <thead><tr><th scope="col">${esc(config.periodHeading || 'Period')}</th>${columns.map((label) => `<th scope="col">${esc(label)}</th>`).join('')}</tr></thead>
          <tbody>${tableRows.map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>
    </details>` : ''}
  </div>`;
}
interactiveBarChartHTML._seq = 0;

/**
 * Bind every bar chart inside root. Safe to call repeatedly; bound charts are
 * skipped.
 * @param {ParentNode|Element|null|undefined} root
 */
export function initInteractiveBarCharts(root) {
  if (typeof document === 'undefined' || !root?.querySelectorAll) return;
  root.querySelectorAll('[data-interactive-bar]').forEach((wrapper) => {
    const wrapperEl = /** @type {HTMLElement} */ (wrapper);
    if (wrapperEl.dataset.ibarBound === '1') return;
    const plot = wrapperEl.querySelector('.ibar__plot');
    const points = /** @type {HTMLElement[]} */ ([...wrapperEl.querySelectorAll('.ibar__point')]);
    const readouts = /** @type {HTMLElement[]} */ ([...wrapperEl.querySelectorAll('[data-ibar-readout]')]);
    if (!(plot instanceof HTMLElement) || !points.length) return;
    wrapperEl.dataset.ibarBound = '1';
    let selected = Number(wrapperEl.getAttribute('data-selected-index') || 0);
    const select = (index) => {
      selected = Math.max(0, Math.min(points.length - 1, Number(index) || 0));
      plot.setAttribute('data-selected-index', String(selected));
      points.forEach((point, i) => {
        point.classList.toggle('is-selected', i === selected);
        point.setAttribute('aria-pressed', String(i === selected));
      });
      readouts.forEach((readout, i) => { readout.hidden = i !== selected; });
    };
    points.forEach((point, index) => {
      point.addEventListener('click', () => select(index));
      point.addEventListener('focus', () => select(index));
    });
    plot.addEventListener('keydown', (event) => {
      let next = selected;
      if (event.key === 'ArrowLeft') next = selected - 1;
      else if (event.key === 'ArrowRight') next = selected + 1;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = points.length - 1;
      else return;
      event.preventDefault();
      select(next);
      try { points[selected]?.focus({ preventScroll: true }); } catch (_) { /* best effort */ }
    });
    select(selected);
  });
}
