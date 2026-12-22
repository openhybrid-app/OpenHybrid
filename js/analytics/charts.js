// ==========================================
// ANALYTICS CHART RENDERERS (analytics/charts.js)
// ==========================================
import { rpeColour } from './utils.js';
import { formatDayMonth } from '../dates.js';
import { normalizeWeighIns } from '../metrics/bodyweight.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';

// Shared helper: smooth cubic-bezier path through an array of [x,y] points
function _smoothBezierPath(pts) {
  if (pts.length < 2) return '';
  let d = `M ${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const tension = 0.38;
    const cp1x = p0[0] + (p1[0] - p0[0]) * tension;
    const cp2x = p1[0] - (p1[0] - p0[0]) * tension;
    d += ` C ${cp1x.toFixed(1)},${p0[1].toFixed(1)} ${cp2x.toFixed(1)},${p1[1].toFixed(1)} ${p1[0].toFixed(1)},${p1[1].toFixed(1)}`;
  }
  return d;
}

// Unique id helper for SVG gradients (avoids collisions when chart re-renders)
let _gid = 0;
function _uid() { return 'g' + (++_gid); }

export function renderVolumeChart(container, weekLabels, volData, runData, highlightIdx = -1) {
  if (!container || weekLabels.length < 1) {
    if (container) container.innerHTML = '<p style="color:color-mix(in srgb, var(--text) 60%, transparent);font-size:0.9rem;padding:12px 0;">Log workouts to see volume trends.</p>';
    return;
  }

  const W = 400, H = 200, PAD_L = 50, PAD_B = 30, PAD_T = 20, PAD_R = 15;
  const chartW = W - PAD_L - PAD_R;
  const chartH = H - PAD_B - PAD_T;

  const maxVol = Math.max(...volData, 1);
  const maxRun = Math.max(...runData, 1);
  const n      = weekLabels.length;
  const barW   = Math.max(8, Math.floor(chartW / n) - 6);

  const vGrad = _uid(), rGrad = _uid();
  const defs = `<defs>
    <linearGradient id="${vGrad}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%"   stop-color="var(--data-1)" stop-opacity="1"/>
      <stop offset="100%" stop-color="var(--data-1)" stop-opacity="0.55"/>
    </linearGradient>
    <linearGradient id="${rGrad}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%"   stop-color="var(--data-6)" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="var(--data-6)" stop-opacity="0"/>
    </linearGradient>
  </defs>`;

  let bars = '';
  const runXY = [];

  weekLabels.forEach((label, i) => {
    const x    = PAD_L + (i / n) * chartW + (chartW / n - barW) / 2;
    const barH = volData[i] > 0 ? Math.max(3, (volData[i] / maxVol) * chartH) : 0;
    const y    = PAD_T + chartH - barH;
    const isHL = i === highlightIdx;

    if (barH > 0) {
      bars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${barH.toFixed(1)}"
        fill="${isHL ? 'var(--info)' : `url(#${vGrad})`}"
        opacity="${isHL ? 1 : 0.8}" rx="4"/>`;
      if (isHL) {
        // Bright top-cap accent on highlighted bar
        bars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="3" fill="var(--info)" rx="2" opacity="0.9"/>`;
      }
    }

    const rx = PAD_L + (i / n) * chartW + chartW / n / 2;
    if (runData[i] > 0) {
      runXY.push([rx, PAD_T + chartH - (runData[i] / maxRun) * chartH, i]);
    }
  });

  // Smooth bezier run line + gradient area fill
  let runSvg = '';
  if (runXY.length >= 2) {
    const pts    = runXY.map(p => [p[0], p[1]]);
    const smooth = _smoothBezierPath(pts);
    const areaD  = smooth + ` L ${pts[pts.length-1][0].toFixed(1)},${(PAD_T+chartH).toFixed(1)} L ${pts[0][0].toFixed(1)},${(PAD_T+chartH).toFixed(1)} Z`;
    runSvg = `<path d="${areaD}" fill="url(#${rGrad})"/>`;
    runSvg += `<path d="${smooth}" fill="none" stroke="var(--data-6)" stroke-width="2.5" stroke-linecap="round"/>`;
    runXY.forEach(([cx, cy, i]) => {
      const isHL = i === highlightIdx;
      runSvg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isHL ? 5.5 : 4}" fill="var(--data-6)" stroke="var(--surface-1)" stroke-width="${isHL ? 2 : 1.5}"/>`;
    });
  }

  let yAxis = '';
  for (let t = 0; t <= 2; t++) {
    const val = Math.round((maxVol / 2) * t);
    const vy  = PAD_T + chartH - (t / 2) * chartH;
    const lbl = val > 999 ? (val / 1000).toFixed(1) + 'k' : val;
    yAxis += `<text x="${PAD_L - 8}" y="${(vy + 4).toFixed(1)}" text-anchor="end" font-size="11" font-weight="600" fill="color-mix(in srgb, var(--text) 50%, transparent)">${lbl}</text>`;
    yAxis += `<line x1="${PAD_L}" y1="${vy.toFixed(1)}" x2="${W - PAD_R}" y2="${vy.toFixed(1)}" stroke="color-mix(in srgb, var(--text) 7%, transparent)" stroke-width="1"/>`;
  }

  let xAxis = '';
  weekLabels.forEach((label, i) => {
    const lx   = PAD_L + (i / n) * chartW + chartW / n / 2;
    const isHL = i === highlightIdx;
    xAxis += `<text x="${lx.toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="11"
      font-weight="${isHL ? 800 : 600}"
      fill="${isHL ? 'var(--info)' : 'color-mix(in srgb, var(--text) 55%, transparent)'}">${label}</text>`;
  });

  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">${defs}${yAxis}${bars}${runSvg}${xAxis}</svg>`;
}

export function renderRpeChart(container, weekLabels, rpeData) {
  if (!container) return;
  if (weekLabels.length === 0 || rpeData.every(r => r === 0)) {
    container.innerHTML = '<p style="color:color-mix(in srgb, var(--text) 60%, transparent);font-size:0.9rem;padding:12px 0;">Log RPE on workouts to see fatigue trends.</p>';
    return;
  }

  const W = 400, H = 150, PAD_L = 40, PAD_B = 30, PAD_T = 15, PAD_R = 15;
  const chartW = W - PAD_L - PAD_R;
  const chartH = H - PAD_B - PAD_T;
  const n = weekLabels.length;

  const band = (yPct, h, colour) => {
    const y = PAD_T + chartH * (1 - yPct - h);
    return `<rect x="${PAD_L}" y="${y.toFixed(1)}" width="${chartW}" height="${(chartH * h).toFixed(1)}" fill="${colour}" opacity="0.15"/>`;
  };
  const bands = band(0, 6 / 10, 'var(--success)') + band(0.6, 2 / 10, 'var(--warning)') + band(0.8, 2 / 10, 'var(--danger)');

  let points = '';
  let dots = '';
  weekLabels.forEach((label, i) => {
    const rx = PAD_L + (i / n) * chartW + chartW / n / 2;
    const ry = rpeData[i] > 0 ? PAD_T + chartH - (rpeData[i] / 10) * chartH : PAD_T + chartH;
    if (rpeData[i] > 0) {
      points += `${rx.toFixed(1)},${ry.toFixed(1)} `;
      dots += `<circle cx="${rx.toFixed(1)}" cy="${ry.toFixed(1)}" r="5" fill="${rpeColour(rpeData[i])}" stroke="var(--surface-1)" stroke-width="2"/>`;
    }
  });

  // Smooth bezier curve instead of polyline
  const nonZeroPts = weekLabels.map((_, i) => {
    if (rpeData[i] <= 0) return null;
    return [PAD_L + (i / n) * chartW + chartW / n / 2, PAD_T + chartH - (rpeData[i] / 10) * chartH];
  }).filter(Boolean);

  const line = nonZeroPts.length >= 2
    ? `<path d="${_smoothBezierPath(nonZeroPts)}" fill="none" stroke="color-mix(in srgb, var(--text) 45%, transparent)" stroke-width="2.5" stroke-linecap="round"/>`
    : '';

  let xAxis = '';
  weekLabels.forEach((label, i) => {
    const lx = PAD_L + (i / n) * chartW + chartW / n / 2;
    xAxis += `<text x="${lx.toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="12" font-weight="600" fill="color-mix(in srgb, var(--text) 90%, transparent)">${label}</text>`;
  });

  const yLabels = [[6, 'var(--warning)'], [8, 'var(--danger)']].map(([v, c]) => {
    const vy = PAD_T + chartH - (v / 10) * chartH;
    return `<text x="${PAD_L - 8}" y="${(vy + 4).toFixed(1)}" text-anchor="end" font-size="12" font-weight="bold" fill="${c}">${v}</text>
      <line x1="${PAD_L}" y1="${vy.toFixed(1)}" x2="${W - PAD_R}" y2="${vy.toFixed(1)}" stroke="${c}" stroke-width="1.5" opacity="0.4"/>`;
  }).join('');

  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">${bands}${yLabels}${line}${dots}${xAxis}</svg>`;
}

export function renderBodyWeightChart(container, bwLog) {
  if (!container) return;
  const validEntries = (bwLog || []).filter(e => e && e.date && e.weight > 0);
  if (validEntries.length < 2) {
    container.innerHTML = validEntries.length === 1
      ? `<p style="color:color-mix(in srgb, var(--text) 80%, transparent);font-size:0.85rem;padding:8px 0;">One entry logged (${validEntries[0].weight} kg). Log more to see a trend.</p>`
      : '<p style="color:color-mix(in srgb, var(--text) 60%, transparent);font-size:0.75rem;">Log body weight to see trend.</p>';
    return;
  }

  const sorted = [...validEntries].sort((a, b) => a.date.localeCompare(b.date));
  const weights = sorted.map(e => e.weight);
  const labels  = sorted.map(e => formatDayMonth(e.date));

  const W = 400, H = 150, PAD_L = 45, PAD_B = 30, PAD_T = 15, PAD_R = 10;
  const chartW = W - PAD_L - PAD_R;
  const chartH = H - PAD_B - PAD_T;
  const n = weights.length;
  const minW = Math.min(...weights);
  const maxW = Math.max(...weights);
  const rangeW = Math.max(maxW - minW, 2);

  const toX = i => PAD_L + (i / (n - 1)) * chartW;
  const toY = w => PAD_T + chartH - ((w - (minW - 1)) / (rangeW + 2)) * chartH;

  const points = weights.map((w, i) => `${toX(i).toFixed(1)},${toY(w).toFixed(1)}`).join(' ');
  const polyline = `<polyline fill="none" stroke="var(--data-5)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="${points}"/>`;

  const fillPath = `M ${toX(0).toFixed(1)},${(PAD_T + chartH).toFixed(1)} ` +
    weights.map((w, i) => `L ${toX(i).toFixed(1)},${toY(w).toFixed(1)}`).join(' ') +
    ` L ${toX(n - 1).toFixed(1)},${(PAD_T + chartH).toFixed(1)} Z`;
  const fill = `<path d="${fillPath}" fill="var(--data-5)" opacity="0.12"/>`;

  let dots = '';
  weights.forEach((w, i) => {
    dots += `<circle cx="${toX(i).toFixed(1)}" cy="${toY(w).toFixed(1)}" r="4" fill="var(--data-5)" stroke="var(--surface-1)" stroke-width="2"/>`;
  });

  const specialIdx = new Set([0, n - 1, weights.indexOf(minW), weights.indexOf(maxW)]);
  let valueLabels = '';
  specialIdx.forEach(i => {
    const x = toX(i);
    const y = toY(weights[i]);
    const above = y > PAD_T + 20;
    valueLabels += `<text x="${x.toFixed(1)}" y="${(above ? y - 8 : y + 18).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="color-mix(in srgb, var(--text) 90%, transparent)">${weights[i].toFixed(1)}</text>`;
  });

  let xAxis = '';
  const step = n <= 8 ? 1 : Math.ceil(n / 6);
  for (let i = 0; i < n; i += step) {
    xAxis += `<text x="${toX(i).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="10" fill="color-mix(in srgb, var(--text) 70%, transparent)">${labels[i]}</text>`;
  }

  [[minW, 'min'], [maxW, 'max']].forEach(([w]) => {
    const vy = toY(w);
    valueLabels += `<line x1="${PAD_L}" y1="${vy.toFixed(1)}" x2="${W - PAD_R}" y2="${vy.toFixed(1)}" stroke="color-mix(in srgb, var(--text) 8%, transparent)" stroke-width="1"/>`;
  });

  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">${fill}${polyline}${dots}${valueLabels}${xAxis}</svg>`;
}

export function renderHrZonesChart(container, weekLabels, zonesData) {
  if (!container) return;
  const hasData = zonesData.some(week => week.some(z => z > 0));
  if (!hasData || weekLabels.length === 0) {
    container.innerHTML = '<p style="color:color-mix(in srgb, var(--text) 60%, transparent);font-size:0.9rem;padding:12px 0;">Import .FIT data to view HR zones.</p>';
    return;
  }

  const W = 400, H = 160, PAD_L = 40, PAD_B = 30, PAD_T = 15, PAD_R = 15;
  const chartW = W - PAD_L - PAD_R;
  const chartH = H - PAD_B - PAD_T;
  const n = weekLabels.length;
  const barW = Math.max(12, Math.floor(chartW / n) - 8);
  const colors = ['var(--accent)', 'var(--success)', 'var(--warning)', 'var(--data-3)', 'var(--danger)'];
  let bars = '';

  weekLabels.forEach((label, i) => {
    const x = PAD_L + (i / n) * chartW + (chartW / n - barW) / 2;
    const weekZones = zonesData[i];
    const totalTime = weekZones.reduce((a, b) => a + b, 0) || 1;
    let currentY = PAD_T + chartH;
    weekZones.forEach((zTime, zIdx) => {
      if (zTime <= 0) return;
      const h = (zTime / totalTime) * chartH;
      currentY -= h;
      bars += `<rect x="${x.toFixed(1)}" y="${currentY.toFixed(1)}" width="${barW}" height="${h.toFixed(1)}" fill="${colors[zIdx]}" opacity="0.9"/>`;
    });
  });

  let xAxis = '';
  weekLabels.forEach((label, i) => {
    const lx = PAD_L + (i / n) * chartW + chartW / n / 2;
    xAxis += `<text x="${lx.toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="12" font-weight="600" fill="color-mix(in srgb, var(--text) 90%, transparent)">${label}</text>`;
  });

  let yAxis = '';
  [0, 50, 100].forEach(pct => {
    const vy = PAD_T + chartH - (pct / 100) * chartH;
    yAxis += `<text x="${PAD_L - 8}" y="${(vy + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="color-mix(in srgb, var(--text) 60%, transparent)">${pct}%</text>
              <line x1="${PAD_L}" y1="${vy.toFixed(1)}" x2="${W - PAD_R}" y2="${vy.toFixed(1)}" stroke="color-mix(in srgb, var(--text) 10%, transparent)" stroke-width="1"/>`;
  });

  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">${yAxis}${bars}${xAxis}</svg>`;
}

export function renderCadenceChart(container, weekLabels, cadenceData) {
  if (!container) return;
  const valid = cadenceData.filter(c => c > 0);
  if (valid.length === 0 || weekLabels.length === 0) {
    container.innerHTML = '<p style="color:color-mix(in srgb, var(--text) 60%, transparent);font-size:0.9rem;padding:12px 0;">Import .FIT data to view cadence trends.</p>';
    return;
  }

  const W = 400, H = 150, PAD_L = 40, PAD_B = 30, PAD_T = 15, PAD_R = 15;
  const chartW = W - PAD_L - PAD_R;
  const chartH = H - PAD_B - PAD_T;
  const n = weekLabels.length;

  const minC = Math.max(120, Math.min(...valid) - 5);
  const maxC = Math.max(...valid) + 5;
  const rangeC = Math.max(maxC - minC, 10);

  const toX = i => PAD_L + (i / n) * chartW + chartW / n / 2;
  const toY = c => PAD_T + chartH - ((c - minC) / rangeC) * chartH;

  let points = '';
  let dots = '';
  weekLabels.forEach((label, i) => {
    const c = cadenceData[i];
    if (c > 0) {
      const x = toX(i), y = toY(c);
      points += `${x.toFixed(1)},${y.toFixed(1)} `;
      dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="var(--warning)" stroke="var(--surface-1)" stroke-width="2"/>
               <text x="${x.toFixed(1)}" y="${(y - 10).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--warning)">${Math.round(c)}</text>`;
    }
  });

  const line = points.trim().split(' ').length >= 2
    ? `<polyline fill="none" stroke="var(--warning)" stroke-width="3" stroke-linejoin="round" points="${points.trim()}"/>` : '';

  let xAxis = '';
  weekLabels.forEach((label, i) => {
    const lx = toX(i);
    xAxis += `<text x="${lx.toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="12" font-weight="600" fill="color-mix(in srgb, var(--text) 90%, transparent)">${label}</text>`;
  });

  let yAxis = '';
  [minC, Math.round((minC + maxC) / 2), maxC].forEach(val => {
    const vy = toY(val);
    yAxis += `<text x="${PAD_L - 8}" y="${(vy + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="color-mix(in srgb, var(--text) 60%, transparent)">${val}</text>
              <line x1="${PAD_L}" y1="${vy.toFixed(1)}" x2="${W - PAD_R}" y2="${vy.toFixed(1)}" stroke="color-mix(in srgb, var(--text) 10%, transparent)" stroke-width="1"/>`;
  });

  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">${yAxis}${line}${dots}${xAxis}</svg>`;
}

export function render1RMProgressChart(container, weekLabels, sqData, bpData, dlData) {
  if (!container) return;
  const hasAny = (sqData.some(v => v > 0) || bpData.some(v => v > 0) || dlData.some(v => v > 0));
  if (!hasAny || weekLabels.length < 1) {
    container.innerHTML = '<p style="color:color-mix(in srgb, var(--text) 60%, transparent);font-size:0.9rem;padding:12px 0;">Complete squat, bench or deadlift sets to see 1RM progress.</p>';
    return;
  }

  const W = 400, H = 190, PAD_L = 52, PAD_B = 30, PAD_T = 22, PAD_R = 15;
  const chartW = W - PAD_L - PAD_R;
  const chartH = H - PAD_B - PAD_T;
  const n = weekLabels.length;

  const allVals = [...sqData, ...bpData, ...dlData].filter(v => v > 0);
  const minVal = Math.max(0, Math.min(...allVals) - 5);
  const maxVal = Math.max(...allVals) + 5;
  const range = Math.max(maxVal - minVal, 1);

  const toX = i => PAD_L + (i / n) * chartW + chartW / n / 2;
  const toY = v => PAD_T + chartH - ((v - minVal) / range) * chartH;

  // Y axis gridlines at 25%, 50%, 75%
  let yAxis = '';
  [0.25, 0.5, 0.75].forEach(pct => {
    const val = minVal + pct * range;
    const vy = toY(val);
    yAxis += `<text x="${PAD_L - 6}" y="${(vy + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--text-2)">${Math.round(val)}</text>`;
    yAxis += `<line x1="${PAD_L}" y1="${vy.toFixed(1)}" x2="${W - PAD_R}" y2="${vy.toFixed(1)}" stroke="color-mix(in srgb, var(--text) 12%, transparent)" stroke-width="1"/>`;
  });

  // X axis labels
  let xAxis = '';
  weekLabels.forEach((label, i) => {
    const lx = toX(i);
    xAxis += `<text x="${lx.toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="10" fill="color-mix(in srgb, var(--text) 70%, transparent)">${label}</text>`;
  });

  // Draw a series line + dots, skipping zeros
  const drawSeries = (data, color) => {
    const nonZero = data.map((v, i) => ({ v, i })).filter(p => p.v > 0);
    if (nonZero.length === 0) return '';
    let result = '';
    if (nonZero.length >= 2) {
      const pts = nonZero.map(p => `${toX(p.i).toFixed(1)},${toY(p.v).toFixed(1)}`).join(' ');
      result += `<polyline fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${pts}"/>`;
    }
    nonZero.forEach(p => {
      result += `<circle cx="${toX(p.i).toFixed(1)}" cy="${toY(p.v).toFixed(1)}" r="4" fill="${color}" stroke="var(--surface-1)" stroke-width="1.5"/>`;
    });
    return result;
  };

  const series = drawSeries(sqData, 'var(--data-1)') + drawSeries(bpData, 'var(--success)') + drawSeries(dlData, 'var(--warning)');

  // Legend at top
  const legend =
    `<circle cx="${PAD_L}" cy="10" r="5" fill="var(--data-1)"/>` +
    `<text x="${PAD_L + 8}" y="14" font-size="10" fill="color-mix(in srgb, var(--text) 80%, transparent)">SQ</text>` +
    `<circle cx="${PAD_L + 38}" cy="10" r="5" fill="var(--success)"/>` +
    `<text x="${PAD_L + 46}" y="14" font-size="10" fill="color-mix(in srgb, var(--text) 80%, transparent)">BP</text>` +
    `<circle cx="${PAD_L + 76}" cy="10" r="5" fill="var(--warning)"/>` +
    `<text x="${PAD_L + 84}" y="14" font-size="10" fill="color-mix(in srgb, var(--text) 80%, transparent)">DL</text>`;

  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">${yAxis}${series}${xAxis}${legend}</svg>`;
}

/**
 * Bodyweight history: daily readings, a 7-day mean, and an optional goal line.
 * Points sit on a real time axis, so a two-week gap reads as a gap rather than
 * one evenly spaced step.
 *
 * Pure string builder so Home and Progress draw the SAME chart: the compact
 * variant only changes geometry (smaller canvas, fewer gridlines/labels, no
 * legend), never the maths. Returns '' when there is nothing to plot.
 *
 * @param {any[]} bwLog
 * @param {{ unit?: string, goal?: number|null, compact?: boolean, idPrefix?: string, ariaLabel?: string }} [options]
 * @returns {string}
 */
export function bodyWeightChartSVG(bwLog, options = {}) {
  const compact = options.compact === true;
  const unit = options.unit || 'kg';
  // ST6: the log and the goal arrive in canonical kilograms. Convert ONCE here
  // — the chart is display-only, so every label, dot and gridline downstream is
  // in the athlete's unit and cannot double-convert.
  const toDisplay = (kg) => fromCanonicalWeight(kg, unit) ?? 0;
  const goalRaw = Number(options.goal);
  const goal = Number.isFinite(goalRaw) && goalRaw > 0 ? toDisplay(goalRaw) : NaN;
  const hasGoal = Number.isFinite(goal) && goal > 0;
  const log = normalizeWeighIns(bwLog).map((entry) => ({ ...entry, weight: toDisplay(entry.weight) }));
  if (log.length < 2) return '';

  const W = compact ? 320 : 400;
  const H = compact ? 118 : 200;
  const PAD_L = compact ? 34 : 46;
  const PAD_R = compact ? 10 : 14;
  const PAD_T = compact ? 12 : 26;
  const PAD_B = compact ? 18 : 30;
  const gridSteps = compact ? 2 : 4;
  const chartW = W - PAD_L - PAD_R;
  const chartH = H - PAD_T - PAD_B;
  const at = (date) => new Date(`${date}T12:00:00`).getTime();
  const t0 = at(log[0].date);
  const t1 = at(log[log.length - 1].date) || t0 + 86400000;
  const xs = log.map((entry) => (t1 === t0 ? PAD_L + chartW / 2 : PAD_L + ((at(entry.date) - t0) / (t1 - t0)) * chartW));
  const weights = log.map((entry) => entry.weight);
  let ymin = Math.min(...weights);
  let ymax = Math.max(...weights);
  if (hasGoal) { ymin = Math.min(ymin, goal); ymax = Math.max(ymax, goal); }
  if (ymin === ymax) { ymin -= 1; ymax += 1; }
  const pad = Math.max((ymax - ymin) * 0.14, 0.5);
  ymin -= pad; ymax += pad;
  const toY = (weight) => PAD_T + chartH - ((weight - ymin) / (ymax - ymin)) * chartH;
  const ys = log.map((entry) => toY(entry.weight));

  const ma = weights.map((_, index) => {
    const window = weights.slice(Math.max(0, index - 6), index + 1);
    return window.reduce((sum, weight) => sum + weight, 0) / window.length;
  });

  let grid = '';
  for (let i = 0; i <= gridSteps; i++) {
    const value = ymin + ((ymax - ymin) * i) / gridSteps;
    const y = toY(value);
    grid += `<line x1="${PAD_L}" y1="${y.toFixed(1)}" x2="${W - PAD_R}" y2="${y.toFixed(1)}" stroke="color-mix(in srgb, var(--text-3) 1400%, transparent)" stroke-width="1"/>`
      + `<text x="${PAD_L - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="9.5" fill="var(--text-2)">${value.toFixed(1)}</text>`;
  }

  const xLabelIdx = compact
    ? [...new Set([0, log.length - 1])]
    : [...new Set([0, Math.floor((log.length - 1) / 2), log.length - 1])];
  const xAxis = xLabelIdx.map((index) => `<text x="${xs[index].toFixed(1)}" y="${H - 5}" text-anchor="${index === 0 ? 'start' : index === log.length - 1 ? 'end' : 'middle'}" font-size="9.5" fill="var(--text-2)">${formatDayMonth(log[index].date)}</text>`).join('');

  const fillPath = `M ${xs[0].toFixed(1)},${(PAD_T + chartH).toFixed(1)} `
    + xs.map((x, index) => `L ${x.toFixed(1)},${ys[index].toFixed(1)}`).join(' ')
    + ` L ${xs[xs.length - 1].toFixed(1)},${(PAD_T + chartH).toFixed(1)} Z`;
  const dailyPath = xs.map((x, index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${ys[index].toFixed(1)}`).join(' ');
  const maPath = xs.map((x, index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${toY(ma[index]).toFixed(1)}`).join(' ');
  const dots = xs.map((x, index) => `<circle cx="${x.toFixed(1)}" cy="${ys[index].toFixed(1)}" r="${compact ? 2.2 : 2.6}" fill="var(--accent)"><title>${log[index].date} · ${weights[index]} ${unit}</title></circle>`).join('');

  const goalLine = hasGoal
    ? `<line x1="${PAD_L}" y1="${toY(goal).toFixed(1)}" x2="${W - PAD_R}" y2="${toY(goal).toFixed(1)}" stroke="var(--warning)" stroke-width="1.5" stroke-dasharray="${compact ? '4 3' : '6 4'}"/>`
      + (compact ? '' : `<text x="${W - PAD_R}" y="${(toY(goal) - 6).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="700" fill="var(--warning)">Goal ${goal} ${unit}</text>`)
    : '';

  // The legend is the only thing the compact card cannot afford; the card's own
  // meta line already names the goal, and the trend line is explained below it.
  const legend = compact ? '' : `<circle cx="${PAD_L}" cy="11" r="3.5" fill="var(--accent)"/>`
    + `<text x="${PAD_L + 8}" y="14.5" font-size="9.5" fill="var(--text-secondary)">Daily</text>`
    + `<line x1="${PAD_L + 44}" y1="11" x2="${PAD_L + 58}" y2="11" stroke="var(--data-2)" stroke-width="2.5"/>`
    + `<text x="${PAD_L + 63}" y="14.5" font-size="9.5" fill="var(--text-secondary)">7d avg</text>`
    + (hasGoal ? `<line x1="${PAD_L + 112}" y1="11" x2="${PAD_L + 126}" y2="11" stroke="var(--warning)" stroke-width="1.5" stroke-dasharray="4 2"/><text x="${PAD_L + 131}" y="14.5" font-size="9.5" fill="var(--text-secondary)">Goal</text>` : '');

  // Two charts can be in the DOM at once (Home stays mounted behind Progress),
  // so the gradient id is per-caller rather than a shared constant.
  const gradientId = `${options.idPrefix || 'bw'}Area`;
  const label = options.ariaLabel || (compact ? 'Bodyweight trend' : 'Body weight history');
  const className = compact ? ' class="home-bw__spark"' : '';
  return `<svg viewBox="0 0 ${W} ${H}"${className} style="width:100%;height:auto;display:block;" role="img" aria-label="${label}">`
    + `<defs><linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--accent)" stop-opacity=".24"/><stop offset="100%" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>`
    + grid
    + `<path d="${fillPath}" fill="url(#${gradientId})"/>`
    + `<path d="${dailyPath}" fill="none" stroke="var(--accent)" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" opacity=".75"/>`
    + `<path d="${maPath}" fill="none" stroke="var(--data-2)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`
    + dots + goalLine + xAxis + legend
    + `</svg>`;
}

/**
 * Progress → Body weight: the full chart, or an honest empty state.
 *
 * @param {HTMLElement|null} container
 * @param {any[]} bwLog
 * @param {{ unit?: string, goal?: number|null }} [options]
 */
export function renderBodyWeightWithMA(container, bwLog, options = {}) {
  if (!container) return;
  const svg = bodyWeightChartSVG(bwLog, options);
  if (svg) { container.innerHTML = svg; return; }
  const unit = options.unit || 'kg';
  const log = normalizeWeighIns(bwLog);
  container.innerHTML = log.length === 1
    ? `<p style="color:var(--text-secondary);font-size:.85rem;padding:8px 0;">One entry logged (${log[0].weight} ${unit}). Log another to see the trend.</p>`
    : '<p style="color:var(--text-muted);font-size:.78rem;padding:8px 0;">Log body weight to see the trend.</p>';
}

/**
 * One measurement site as a bare SVG line: oldest reading on the left, newest
 * on the right, with min/mid/max and date labels. No averaging and no goal —
 * this is the tape (or an entered body-fat percentage), not the scale. Under
 * two readings there is no trend to draw, so say what is missing rather than
 * stretch one dot across the card.
 *
 * Pure string output so the same chart can be embedded in a band, a sheet or a
 * rendered screen without a container. `renderSiteTrend` is the DOM wrapper.
 *
 * @param {Array<{ date: string, value: number }>} points
 * @param {{ unit?: string, label?: string, percent?: boolean }} [options]
 */
export function siteTrendHTML(points, options = {}) {
  const label = options.label || 'Measurement';
  const percent = Boolean(options.percent);
  const unit = percent ? '%' : (options.unit || 'cm');
  const formatValue = (value) => (percent ? `${value.toFixed(1)}%` : `${value.toFixed(1)} ${unit}`);
  const formatAxis = (value) => (percent ? `${value.toFixed(1)}%` : `${value.toFixed(1)} ${unit}`);
  const readings = (Array.isArray(points) ? points : [])
    .filter((point) => point && typeof point.date === 'string' && Number.isFinite(Number(point.value)))
    .map((point) => ({ date: point.date, value: Number(point.value) }))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (readings.length < 2) {
    return `<p class="bw-ms-trend-note">${readings.length === 1
      ? `One ${label} reading logged (${formatValue(readings[0].value)}). Log another to see the trend.`
      : `Log ${label} twice to see the trend.`}</p>`;
  }

  const W = 400, H = 170;
  const PAD_L = 48, PAD_R = 14, PAD_T = 22, PAD_B = 30;
  const chartW = W - PAD_L - PAD_R;
  const chartH = H - PAD_T - PAD_B;
  const values = readings.map((reading) => reading.value);
  let ymin = Math.min(...values);
  let ymax = Math.max(...values);
  if (ymin === ymax) { ymin -= 1; ymax += 1; }
  const pad = Math.max((ymax - ymin) * 0.16, 0.3);
  ymin -= pad; ymax += pad;
  const toY = (value) => PAD_T + chartH - ((value - ymin) / (ymax - ymin)) * chartH;
  const xs = readings.map((_, index) => PAD_L + (index / (readings.length - 1)) * chartW);

  let grid = '';
  for (let index = 0; index <= 2; index++) {
    const value = ymin + ((ymax - ymin) * index) / 2;
    const y = toY(value);
    grid += `<line class="bw-site-grid" x1="${PAD_L}" y1="${y.toFixed(1)}" x2="${W - PAD_R}" y2="${y.toFixed(1)}"/>`
      + `<text x="${PAD_L - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="9.5">${formatAxis(value)}</text>`;
  }

  const labelIndexes = [...new Set([0, Math.floor((readings.length - 1) / 2), readings.length - 1])];
  const dateLabels = labelIndexes.map((index) => `<text x="${xs[index].toFixed(1)}" y="${H - 7}" text-anchor="${index === 0 ? 'start' : index === readings.length - 1 ? 'end' : 'middle'}" font-size="9.5">${formatDayMonth(readings[index].date)}</text>`).join('');
  const line = readings.map((reading, index) => `${index === 0 ? 'M' : 'L'}${xs[index].toFixed(1)},${toY(reading.value).toFixed(1)}`).join(' ');
  const dots = readings.map((reading, index) => `<circle class="bw-site-dot" cx="${xs[index].toFixed(1)}" cy="${toY(reading.value).toFixed(1)}" r="2.8"><title>${reading.date} · ${formatValue(reading.value)}</title></circle>`).join('');
  const first = readings[0];
  const latest = readings[readings.length - 1];
  const change = latest.value - first.value;
  const ariaLabel = `${label} trend (${unit}): ${formatValue(first.value)} on ${formatDayMonth(first.date)}, `
    + `${formatValue(latest.value)} on ${formatDayMonth(latest.date)}, `
    + `${change > 0 ? '+' : ''}${formatValue(change)}`;

  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="${ariaLabel}">`
    + grid
    + `<path class="bw-site-line" d="${line}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
    + dots + dateLabels
    + `</svg>`;
}

/**
 * Paint one site's trend into a container. Kept as the DOM-facing name because
 * the Bodyweight card's click handler and its browser checks already use it.
 *
 * @param {HTMLElement|null} container
 * @param {Array<{ date: string, value: number }>} points
 * @param {{ unit?: string, label?: string, percent?: boolean }} [options]
 */
export function renderSiteTrend(container, points, options = {}) {
  if (!container) return;
  container.innerHTML = siteTrendHTML(points, options);
}

export function renderConsistencyHeatmap(container, trainingDays, weekLabels) {
  if (!container) return;
  if (!trainingDays || trainingDays.length === 0) {
    container.innerHTML = '<p style="color:color-mix(in srgb, var(--text) 60%, transparent);font-size:0.9rem;padding:12px 0;">Log workouts to see your training calendar.</p>';
    return;
  }

  const CELL = 13, GAP = 2, STEP = 15;
  const PAD_L = 20, PAD_T = 18;
  const nWeeks = weekLabels.length;
  const nDays = 7;
  const gridW = PAD_L + nWeeks * STEP;
  const gridH = PAD_T + nDays * STEP;
  const legendH = 18;
  const totalH = gridH + legendH;

  // Background grid
  let bg = '';
  for (let w = 0; w < nWeeks; w++) {
    for (let d = 0; d < nDays; d++) {
      const cx = PAD_L + w * STEP;
      const cy = PAD_T + d * STEP;
      bg += `<rect x="${cx}" y="${cy}" width="${CELL}" height="${CELL}" fill="color-mix(in srgb, var(--text) 5%, transparent)" rx="2"/>`;
    }
  }

  // Week labels above columns
  let wkLabels = '';
  weekLabels.forEach((lbl, w) => {
    const cx = PAD_L + w * STEP + CELL / 2;
    wkLabels += `<text x="${cx}" y="${PAD_T - 4}" text-anchor="middle" font-size="9" fill="color-mix(in srgb, var(--text) 40%, transparent)">${lbl}</text>`;
  });

  // Day labels left column
  const dayNames = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  let dayLabels = '';
  dayNames.forEach((name, d) => {
    const cy = PAD_T + d * STEP + CELL / 2 + 3;
    dayLabels += `<text x="${PAD_L - 4}" y="${cy}" text-anchor="end" font-size="9" fill="color-mix(in srgb, var(--text) 40%, transparent)">${name}</text>`;
  });

  // Overlay trained cells
  let cells = '';
  trainingDays.forEach(({ week, dayIdx, gym, run }) => {
    const w = week - 1;
    // Number.isFinite first: a non-numeric week key (an archived activation)
    // parses to NaN, and every NaN comparison below is false — so the range
    // guard alone let it through and emitted <rect x="NaN">, an invisible cell.
    if (!Number.isFinite(w) || !Number.isFinite(dayIdx)) return;
    if (w < 0 || w >= nWeeks || dayIdx < 0 || dayIdx >= nDays) return;
    const cx = PAD_L + w * STEP;
    const cy = PAD_T + dayIdx * STEP;
    let color;
    if (gym && run) color = 'var(--success)';
    else if (gym)   color = 'var(--data-1)';
    else if (run)   color = 'var(--data-6)';
    else return;
    cells += `<rect x="${cx}" y="${cy}" width="${CELL}" height="${CELL}" fill="${color}" opacity="0.85" rx="2"/>`;
  });

  // Legend row at bottom
  const ly = gridH + 4;
  const legend =
    `<rect x="${PAD_L}" y="${ly}" width="10" height="10" fill="var(--data-1)" rx="2"/>` +
    `<text x="${PAD_L + 13}" y="${ly + 8}" font-size="9" fill="color-mix(in srgb, var(--text) 70%, transparent)">Gym</text>` +
    `<rect x="${PAD_L + 38}" y="${ly}" width="10" height="10" fill="var(--data-6)" rx="2"/>` +
    `<text x="${PAD_L + 51}" y="${ly + 8}" font-size="9" fill="color-mix(in srgb, var(--text) 70%, transparent)">Run</text>` +
    `<rect x="${PAD_L + 74}" y="${ly}" width="10" height="10" fill="var(--success)" rx="2"/>` +
    `<text x="${PAD_L + 87}" y="${ly + 8}" font-size="9" fill="color-mix(in srgb, var(--text) 70%, transparent)">Both</text>`;

  container.innerHTML = `<svg viewBox="0 0 ${gridW} ${totalH}" style="width:100%;height:auto;display:block;">${bg}${wkLabels}${dayLabels}${cells}${legend}</svg>`;
}

export function renderPaceLineChart(container, weekLabels, paceData, thresholdSecs) {
  if (!container) return;
  const nonZero = paceData.filter(s => s > 0);
  if (nonZero.length === 0 || weekLabels.length < 1) {
    container.innerHTML = '<p style="color:color-mix(in srgb, var(--text) 60%, transparent);font-size:0.9rem;padding:12px 0;">Log runs with time to see pace trend.</p>';
    return;
  }

  const W = 400, H = 165, PAD_L = 44, PAD_B = 30, PAD_T = 15, PAD_R = 15;
  const chartW = W - PAD_L - PAD_R;
  const chartH = H - PAD_B - PAD_T;
  const n = weekLabels.length;

  const minPace = Math.min(...nonZero) - 5;
  const maxPace = Math.max(...nonZero) + 5;
  const range = Math.max(maxPace - minPace, 1);

  const toX = i => PAD_L + (i / n) * chartW + chartW / n / 2;
  const toY = s => PAD_T + chartH - ((s - minPace) / range) * chartH;

  const fmtPace = s => {
    const sec = Math.round(s);
    return Math.floor(sec / 60) + ':' + (sec % 60).toString().padStart(2, '0');
  };

  // Y axis gridlines at 3 levels
  let yAxis = '';
  [0.25, 0.5, 0.75].forEach(pct => {
    const val = minPace + pct * range;
    const vy = toY(val);
    yAxis += `<text x="${PAD_L - 6}" y="${(vy + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="color-mix(in srgb, var(--text) 50%, transparent)">${fmtPace(val)}</text>`;
    yAxis += `<line x1="${PAD_L}" y1="${vy.toFixed(1)}" x2="${W - PAD_R}" y2="${vy.toFixed(1)}" stroke="color-mix(in srgb, var(--text) 12%, transparent)" stroke-width="1"/>`;
  });

  // Threshold band and line
  let thresholdSvg = '';
  if (thresholdSecs > 0) {
    const ty = toY(thresholdSecs);
    const easyY = toY(thresholdSecs * 1.15);
    // Shade band between threshold and easy zone (lower secs = higher on chart)
    const bandTop = Math.min(ty, easyY);
    const bandBot = Math.max(ty, easyY);
    const bandH = bandBot - bandTop;
    if (bandH > 0) {
      thresholdSvg += `<rect x="${PAD_L}" y="${bandTop.toFixed(1)}" width="${chartW}" height="${bandH.toFixed(1)}" fill="var(--warning)" opacity="0.10"/>`;
    }
    thresholdSvg += `<line x1="${PAD_L}" y1="${ty.toFixed(1)}" x2="${W - PAD_R}" y2="${ty.toFixed(1)}" stroke="var(--warning)" stroke-width="1.5" stroke-dasharray="5,3" opacity="0.8"/>`;
    thresholdSvg += `<text x="${W - PAD_R}" y="${(ty - 4).toFixed(1)}" text-anchor="end" font-size="9" fill="var(--warning)">Threshold</text>`;
  }

  // Smooth bezier pace line + gradient fill + coloured dots
  const paceNonZero = weekLabels.map((_, i) => {
    if (paceData[i] <= 0) return null;
    return [toX(i), toY(paceData[i]), i];
  }).filter(Boolean);

  let dots = '';
  let line  = '';
  if (paceNonZero.length >= 2) {
    const paceGrad = _uid();
    const pts    = paceNonZero.map(p => [p[0], p[1]]);
    const smooth = _smoothBezierPath(pts);
    const areaD  = smooth + ` L ${pts[pts.length-1][0].toFixed(1)},${(PAD_T+chartH).toFixed(1)} L ${pts[0][0].toFixed(1)},${(PAD_T+chartH).toFixed(1)} Z`;
    line = `<defs><linearGradient id="${paceGrad}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="var(--data-6)" stop-opacity="0.3"/>
      <stop offset="100%" stop-color="var(--data-6)" stop-opacity="0"/>
    </linearGradient></defs>
    <path d="${areaD}" fill="url(#${paceGrad})"/>
    <path d="${smooth}" fill="none" stroke="color-mix(in srgb, var(--data-6) 80%, transparent)" stroke-width="2.5" stroke-linecap="round"/>`;
  }
  paceNonZero.forEach(([x, y, i]) => {
    const s = paceData[i];
    let dotColor = 'var(--data-6)';
    if (thresholdSecs > 0) {
      dotColor = s > thresholdSecs * 1.15 ? 'var(--success)' : s > thresholdSecs ? 'var(--warning)' : 'var(--danger)';
    }
    dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="${dotColor}" stroke="var(--surface-1)" stroke-width="1.5"/>`;
  });

  // X axis
  let xAxis = '';
  weekLabels.forEach((label, i) => {
    const lx = toX(i);
    xAxis += `<text x="${lx.toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="10" fill="color-mix(in srgb, var(--text) 70%, transparent)">${label}</text>`;
  });

  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">${yAxis}${thresholdSvg}${line}${dots}${xAxis}</svg>`;
}

export function renderACWRChart(container, weekLabels, atlSeries, ctlSeries) {
  if (!container) return;
  const valid = atlSeries.some(v => v > 0) || ctlSeries.some(v => v > 0);
  if (!valid || weekLabels.length < 2) {
    container.innerHTML = '<p style="color:color-mix(in srgb, var(--text) 60%, transparent);font-size:0.9rem;padding:12px 0;">Log sessions with RPE and duration to unlock load history.</p>';
    return;
  }

  const W = 400, H = 200, PAD_L = 42, PAD_B = 28, PAD_T = 15, PAD_R = 15;
  const chartW = W - PAD_L - PAD_R;
  const chartH = H - PAD_B - PAD_T;
  const n = weekLabels.length;

  const maxVal = Math.max(...atlSeries, ...ctlSeries, 1);
  const toX = i => PAD_L + (i / (n - 1)) * chartW;
  const toY = v => PAD_T + chartH - (v / maxVal) * chartH;

  // Safe zone band: ATL 0.8–1.3× CTL
  let bandSvg = '';
  let safePts1 = '', safePts2 = '';
  for (let i = 0; i < n; i++) {
    const ctl = ctlSeries[i];
    if (ctl > 0) {
      safePts1 += `${toX(i).toFixed(1)},${toY(ctl * 0.8).toFixed(1)} `;
      safePts2 += `${toX(i).toFixed(1)},${toY(ctl * 1.3).toFixed(1)} `;
    }
  }
  const allPts = safePts1 + safePts2.split(' ').filter(Boolean).reverse().join(' ');
  if (allPts.trim()) {
    bandSvg = `<polygon points="${allPts}" fill="var(--success)" opacity="0.08"/>`;
  }

  // CTL line (blue, dashed) — smooth bezier
  const ctlNonZero = ctlSeries.map((v, i) => v > 0 ? [toX(i), toY(v)] : null).filter(Boolean);
  const ctlLine = ctlNonZero.length >= 2
    ? `<path d="${_smoothBezierPath(ctlNonZero)}" fill="none" stroke="var(--data-1)" stroke-width="2" stroke-dasharray="6,3" stroke-linecap="round"/>`
    : '';

  // ATL line (amber, solid) — smooth bezier + gradient area fill
  const atlNonZero = atlSeries.map((v, i) => v > 0 ? [toX(i), toY(v), i] : null).filter(Boolean);
  let atlLine = '', atlDots = '';
  if (atlNonZero.length >= 2) {
    const atlPts  = atlNonZero.map(p => [p[0], p[1]]);
    const smooth  = _smoothBezierPath(atlPts);
    const atlGrad = _uid();
    const areaD   = smooth + ` L ${atlPts[atlPts.length-1][0].toFixed(1)},${(PAD_T+chartH).toFixed(1)} L ${atlPts[0][0].toFixed(1)},${(PAD_T+chartH).toFixed(1)} Z`;
    atlLine = `<defs><linearGradient id="${atlGrad}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="var(--warning)" stop-opacity="0.2"/>
      <stop offset="100%" stop-color="var(--warning)" stop-opacity="0"/>
    </linearGradient></defs>
    <path d="${areaD}" fill="url(#${atlGrad})"/>
    <path d="${smooth}" fill="none" stroke="var(--warning)" stroke-width="2.5" stroke-linecap="round"/>`;
  } else if (atlNonZero.length === 1) {
    atlLine = '';
  }
  atlNonZero.forEach(([cx, cy, i]) => {
    const acwr = ctlSeries[i] > 0 ? atlSeries[i] / ctlSeries[i] : 0;
    const dc   = acwr === 0 ? 'var(--text-2)' : acwr <= 1.0 ? 'var(--success)' : acwr <= 1.3 ? 'var(--warning)' : 'var(--danger)';
    atlDots += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.5" fill="${dc}" stroke="var(--surface-1)" stroke-width="1.5"/>`;
  });

  // Y axis gridlines
  let yAxis = '';
  [0.25, 0.5, 0.75, 1].forEach(pct => {
    const val = Math.round(maxVal * pct);
    const vy  = toY(maxVal * pct);
    yAxis += `<text x="${PAD_L - 5}" y="${(vy + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="color-mix(in srgb, var(--text) 45%, transparent)">${val}</text>`;
    yAxis += `<line x1="${PAD_L}" y1="${vy.toFixed(1)}" x2="${W - PAD_R}" y2="${vy.toFixed(1)}" stroke="color-mix(in srgb, var(--text) 8%, transparent)" stroke-width="1"/>`;
  });

  // X axis labels (show every 2nd to avoid crowding)
  let xAxis = '';
  weekLabels.forEach((label, i) => {
    if (n > 8 && i % 2 !== 0) return;
    xAxis += `<text x="${toX(i).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="10" fill="color-mix(in srgb, var(--text) 60%, transparent)">${label}</text>`;
  });

  // Legend
  const legend = `
    <text x="${PAD_L}" y="${PAD_T - 2}" font-size="9" fill="var(--warning)">▬ ATL (acute)</text>
    <text x="${PAD_L + 90}" y="${PAD_T - 2}" font-size="9" fill="var(--data-1)" stroke-dasharray="4,2">- - CTL (chronic)</text>
    <text x="${PAD_L + 195}" y="${PAD_T - 2}" font-size="9" fill="var(--success)">■ Safe zone</text>`;

  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">${yAxis}${bandSvg}${ctlLine}${atlLine}${atlDots}${xAxis}${legend}</svg>`;
}
