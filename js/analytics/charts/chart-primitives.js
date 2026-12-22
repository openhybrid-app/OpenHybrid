// @ts-check
// ==========================================
// CHART PRIMITIVES — analytics/charts/chart-primitives.js
// Shared SVG building blocks. No DOM writes — return SVG strings only.
// ==========================================
import { escapeHtml, safeCssColor } from '../../util.js';

let _gid = 100;
export function uid() { return 'cp' + (++_gid); }

// Smooth cubic-bezier path through [x,y] points.
export function bezierPath(pts) {
  if (!pts || pts.length < 2) return '';
  let d = `M ${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1], p1 = pts[i];
    const t  = 0.38;
    const cp1x = p0[0] + (p1[0] - p0[0]) * t;
    const cp2x = p1[0] - (p1[0] - p0[0]) * t;
    d += ` C ${cp1x.toFixed(1)},${p0[1].toFixed(1)} ${cp2x.toFixed(1)},${p1[1].toFixed(1)} ${p1[0].toFixed(1)},${p1[1].toFixed(1)}`;
  }
  return d;
}

// Gradient definition SVG string.
export function linearGradientV(id, colorTop, opTop, colorBot, opBot) {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="${colorTop}" stop-opacity="${opTop}"/>
    <stop offset="100%" stop-color="${colorBot}" stop-opacity="${opBot}"/>
  </linearGradient>`;
}

// Horizontal grid lines + y-axis labels.
export function gridLines(ticks, toY, PAD_L, W, PAD_R, fmt) {
  return ticks.map(val => {
    const y = toY(val);
    return `<line x1="${PAD_L}" y1="${y.toFixed(1)}" x2="${W - PAD_R}" y2="${y.toFixed(1)}" stroke="color-mix(in srgb, var(--text) 8%, transparent)" stroke-width="1"/>
    <text x="${PAD_L - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="color-mix(in srgb, var(--text) 45%, transparent)">${fmt ? fmt(val) : val}</text>`;
  }).join('');
}

// X-axis labels.
export function xAxisLabels(labels, toX, y, options = {}) {
  const { step = 1, highlightIdx = -1, fontSize = 10 } = options;
  return labels.map((label, i) => {
    if (i % step !== 0) return '';
    const isHL = i === highlightIdx;
    return `<text x="${toX(i).toFixed(1)}" y="${y}" text-anchor="middle" font-size="${fontSize}"
      font-weight="${isHL ? 700 : 500}"
      fill="${isHL ? 'var(--info)' : 'color-mix(in srgb, var(--text) 55%, transparent)'}">${label}</text>`;
  }).join('');
}

// Area fill path (path + bottom baseline).
export function areaFill(smoothPath, pts, baseY, gradId) {
  if (!pts || pts.length < 2) return '';
  const last = pts[pts.length - 1];
  const first = pts[0];
  return `<path d="${smoothPath} L ${last[0].toFixed(1)},${baseY.toFixed(1)} L ${first[0].toFixed(1)},${baseY.toFixed(1)} Z" fill="url(#${gradId})"/>`;
}

// Dot series with optional highlight.
export function dotSeries(pts, color, r = 4, stroke = 'var(--surface-1)', strokeW = 1.5) {
  return pts.map(([cx, cy]) =>
    `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${color}" stroke="${stroke}" stroke-width="${strokeW}"/>`
  ).join('');
}

// Horizontal reference line with label.
export function refLine(y, PAD_L, W, PAD_R, label, color = 'var(--warning)', dashed = true) {
  const dash = dashed ? 'stroke-dasharray="5,3"' : '';
  return `<line x1="${PAD_L}" y1="${y.toFixed(1)}" x2="${W - PAD_R}" y2="${y.toFixed(1)}" stroke="${color}" stroke-width="1.5" ${dash} opacity="0.85"/>
    <text x="${W - PAD_R}" y="${(y - 4).toFixed(1)}" text-anchor="end" font-size="9" fill="${color}">${label}</text>`;
}

// Shaded band between two y values.
export function shadedBand(y1, y2, PAD_L, W, PAD_R, color, opacity = 0.12) {
  const top = Math.min(y1, y2);
  const h   = Math.abs(y2 - y1);
  return `<rect x="${PAD_L}" y="${top.toFixed(1)}" width="${W - PAD_L - PAD_R}" height="${h.toFixed(1)}" fill="${color}" opacity="${opacity}"/>`;
}

// Trend line path (dashed) from regression array.
export function trendLinePath(trendArr, toX, toY, n, color = 'color-mix(in srgb, var(--text) 30%, transparent)') {
  const pts = trendArr
    .slice(0, n)
    .map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`)
    .join(' ');
  if (!pts) return '';
  return `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.5" stroke-dasharray="4,3" stroke-linecap="round"/>`;
}

// Rolling average line path (solid, semi-transparent).
export function rollingAvgPath(avgArr, toX, toY, color = 'color-mix(in srgb, var(--text) 60%, transparent)') {
  const nonZero = avgArr
    .map((v, i) => ({ v, i }))
    .filter(p => p.v > 0);
  if (nonZero.length < 2) return '';
  const pts = nonZero.map(p => [toX(p.i), toY(p.v)]);
  return `<path d="${bezierPath(pts)}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`;
}

// Delta badge HTML (for use in stat cards).
export function deltaBadge(pct, inverse = false) {
  if (pct === null || !isFinite(pct)) return '';
  const positive = inverse ? pct < 0 : pct > 0;
  const color = positive ? 'var(--success)' : (pct === 0 ? 'color-mix(in srgb, var(--text) 40%, transparent)' : 'var(--danger)');
  const arrow = pct > 0 ? '↑' : (pct < 0 ? '↓' : '→');
  return `<span style="color:${color};font-size:0.75rem;font-weight:700;">${arrow} ${Math.abs(pct).toFixed(0)}%</span>`;
}

// Stat card HTML: primary value + optional delta + sub-label + status.
// Every text field is escaped here because this builder is shared by analytics
// views whose numbers can be derived from imported history. The colour is
// restricted to the values the theme actually uses (a colour is CSS, not text).
export function statCard({ label, value, unit = '', delta = null, sub = '', color = 'var(--data-1)', status = '', inverseDelta = false, action = '', context = '', entity = '', entityName = '', parentContext = '', preserveWeek = false, metricId = '' }) {
  const safeLabel = escapeHtml(label);
  const safeValue = escapeHtml(value);
  const safeUnit = escapeHtml(unit);
  const safeSub = escapeHtml(sub);
  const safeStatus = escapeHtml(status);
  const safeColor = safeCssColor(color);
  const safeAction = escapeHtml(action);
  const deltaHtml = delta !== null
    ? `<div class="mt-1">${deltaBadge(delta, inverseDelta)}<span class="text-xs text-muted ml-1">${safeSub}</span></div>`
    : (safeSub ? `<div class="text-xs text-muted mt-1">${safeSub}</div>` : '');
  const statusHtml = safeStatus ? `<div class="an-stat__status" style="color:${safeColor};">${safeStatus}</div>` : '';
  const tag = action ? 'button' : 'article';
  const actionAttrs = action
    ? ` type="button" data-action="${safeAction}" aria-label="View ${safeLabel} details"${context ? ` data-context="${escapeHtml(context)}"` : ''}${entity ? ` data-entity="${escapeHtml(entity)}"` : ''}${entityName ? ` data-entity-name="${escapeHtml(entityName)}"` : ''}${parentContext ? ` data-parent-context="${escapeHtml(parentContext)}"` : ''}${preserveWeek ? ' data-preserve-week="true"' : ''}${metricId ? ` data-metric-id="${escapeHtml(metricId)}"` : ''}`
    : '';
  return `<${tag}${actionAttrs} class="card-dark flex-col an-stat ${action ? 'an-stat--action' : ''}" style="border:1px solid ${safeColor}18;border-top:2px solid ${safeColor};">
    <div class="an-stat__label">${safeLabel}</div>
    <div class="an-stat__value">${safeValue}<span class="an-stat__unit">${safeUnit}</span></div>
    ${deltaHtml}
    ${statusHtml}
    ${action ? '<span class="an-stat__drill">View details ›</span>' : ''}
  </${tag}>`;
}
