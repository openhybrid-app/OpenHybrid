/* Shared rendering helpers for the Studio 3.0 concepts. */
(function () {
  'use strict';
  const S3 = window.S3 = window.S3 || {};

  S3.esc = function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  S3.fmtTime = function fmtTime(totalSeconds, forceHours) {
    const s = Math.max(0, Math.round(totalSeconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0 || forceHours) return h + ':' + String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
    return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
  };

  S3.smoothPath = function smoothPath(pts) {
    if (!pts.length) return '';
    if (pts.length === 1) return 'M' + pts[0].x + ' ' + pts[0].y;
    let d = 'M' + pts[0].x.toFixed(2) + ' ' + pts[0].y.toFixed(2);
    for (let i = 0; i < pts.length - 1; i += 1) {
      const p0 = pts[i - 1] || pts[i];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2] || p2;
      const t = 0.18;
      const c1x = p1.x + (p2.x - p0.x) * t;
      const c1y = p1.y + (p2.y - p0.y) * t;
      const c2x = p2.x - (p3.x - p1.x) * t;
      const c2y = p2.y - (p3.y - p1.y) * t;
      d += ' C' + c1x.toFixed(2) + ' ' + c1y.toFixed(2) + ',' + c2x.toFixed(2) + ' ' + c2y.toFixed(2) + ',' + p2.x.toFixed(2) + ' ' + p2.y.toFixed(2);
    }
    return d;
  };

  /**
   * Accessible inline SVG line chart. CSS controls stroke/fill via the
   * concept's stylesheet; colours are never the only carrier of meaning.
   */
  S3.makeChart = function makeChart(points, options) {
    const o = Object.assign({
      width: 640, height: 250, padLeft: 46, padRight: 22, padTop: 20, padBottom: 34,
      yTicks: 4, className: 's3-chart', label: 'Trend chart', unit: '', smooth: true,
      area: true, endDot: true, startDot: false, minPad: null, format: null, xLabels: 4,
    }, options || {});
    const values = points.map((p) => p.value);
    let min = Math.min.apply(null, values);
    let max = Math.max.apply(null, values);
    if (o.minPad != null) { min -= o.minPad; max += o.minPad; }
    else {
      const span = max - min || Math.abs(max) * 0.08 || 1;
      min -= span * 0.18;
      max += span * 0.18;
    }
    if (min === max) { min -= 1; max += 1; }
    const w = o.width, h = o.height;
    const x0 = o.padLeft, x1 = w - o.padRight, y0 = o.padTop, y1 = h - o.padBottom;
    const xOf = (i) => points.length <= 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * (i / (points.length - 1));
    const yOf = (v) => y1 - ((v - min) / (max - min)) * (y1 - y0);
    const coords = points.map((p, i) => ({ x: xOf(i), y: yOf(p.value), value: p.value, label: p.label, iso: p.iso }));
    const line = o.smooth ? S3.smoothPath(coords) : coords.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join(' ');
    const area = coords.length ? line + ' L' + coords[coords.length - 1].x.toFixed(2) + ' ' + y1 + ' L' + coords[0].x.toFixed(2) + ' ' + y1 + ' Z' : '';
    const fmt = o.format || ((v) => (Math.round(v * 10) / 10) + (o.unit ? ' ' + o.unit : ''));
    let grid = '';
    for (let t = 0; t <= o.yTicks; t += 1) {
      const v = min + ((max - min) * t) / o.yTicks;
      const y = yOf(v).toFixed(2);
      grid += '<line class="' + o.className + '__grid" x1="' + x0 + '" y1="' + y + '" x2="' + x1 + '" y2="' + y + '"/>' +
        '<text class="' + o.className + '__ylabel" x="' + (x0 - 8) + '" y="' + (Number(y) + 4) + '" text-anchor="end">' + S3.esc(fmt(v)) + '</text>';
    }
    const labelCount = Math.min(o.xLabels, points.length);
    let xLabels = '';
    for (let i = 0; i < labelCount; i += 1) {
      const idx = labelCount === 1 ? 0 : Math.round((i * (points.length - 1)) / (labelCount - 1));
      const p = coords[idx];
      const anchor = i === 0 ? 'start' : i === labelCount - 1 ? 'end' : 'middle';
      xLabels += '<text class="' + o.className + '__xlabel" x="' + p.x.toFixed(2) + '" y="' + (h - 8) + '" text-anchor="' + anchor + '">' + S3.esc(points[idx].label) + '</text>';
    }
    let dots = '';
    if (o.area) dots += '<path class="' + o.className + '__area" d="' + area + '"/>';
    dots += '<path class="' + o.className + '__line" d="' + line + '"/>';
    coords.forEach((p, i) => {
      if (i === coords.length - 1 && o.endDot) dots += '<circle class="' + o.className + '__end" cx="' + p.x.toFixed(2) + '" cy="' + p.y.toFixed(2) + '" r="4.5"/>';
      if (i === 0 && o.startDot) dots += '<circle class="' + o.className + '__start" cx="' + p.x.toFixed(2) + '" cy="' + p.y.toFixed(2) + '" r="3.5"/>';
    });
    const summary = o.label + ': ' + points.map((p) => p.label + ' ' + fmt(p.value)).join(', ');
    const svg = '<svg class="' + o.className + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + S3.esc(summary) + '" preserveAspectRatio="xMidYMid meet">' +
      grid + dots + xLabels + '</svg>';
    return { svg, coords, min, max };
  };

  S3.sparkline = function sparkline(points, options) {
    const o = Object.assign({ width: 120, height: 36, className: 's3-spark', label: 'Trend' }, options || {});
    const values = points.map((p) => (typeof p === 'number' ? p : p.value));
    const min = Math.min.apply(null, values), max = Math.max.apply(null, values);
    const span = max - min || 1;
    const coords = values.map((v, i) => ({
      x: 3 + ((o.width - 6) * i) / Math.max(1, values.length - 1),
      y: o.height - 4 - ((v - min) / span) * (o.height - 8),
    }));
    const d = S3.smoothPath(coords);
    return '<svg class="' + o.className + '" viewBox="0 0 ' + o.width + ' ' + o.height + '" role="img" aria-label="' + S3.esc(o.label) + '">' +
      '<path class="' + o.className + '__line" d="' + d + '"/></svg>';
  };

  S3.ring = function ring(percent, options) {
    const o = Object.assign({ size: 120, stroke: 10, className: 's3-ring', label: '' }, options || {});
    const r = (o.size - o.stroke) / 2;
    const c = 2 * Math.PI * r;
    const dash = Math.max(0, Math.min(100, percent)) / 100 * c;
    return '<svg class="' + o.className + '" viewBox="0 0 ' + o.size + ' ' + o.size + '" width="' + o.size + '" height="' + o.size + '" role="img" aria-label="' + S3.esc(o.label || percent + '%') + '">' +
      '<circle class="' + o.className + '__track" cx="' + o.size / 2 + '" cy="' + o.size / 2 + '" r="' + r + '" fill="none" stroke-width="' + o.stroke + '"/>' +
      '<circle class="' + o.className + '__value" cx="' + o.size / 2 + '" cy="' + o.size / 2 + '" r="' + r + '" fill="none" stroke-width="' + o.stroke + '" stroke-linecap="round" stroke-dasharray="' + dash.toFixed(2) + ' ' + c.toFixed(2) + '" transform="rotate(-90 ' + o.size / 2 + ' ' + o.size / 2 + ')"/>' +
      '</svg>';
  };

  /** Minimal modal sheet scoped to a prototype app; closes on Esc/backdrop, returns focus. */
  S3.openSheet = function openSheet(app, options) {
    S3.closeSheet(app);
    const previous = document.activeElement;
    const layer = document.createElement('div');
    layer.className = 's3-sheet-layer';
    layer.innerHTML =
      '<div class="s3-sheet-scrim" data-sheet-close></div>' +
      '<section class="s3-sheet" role="dialog" aria-modal="true" aria-labelledby="s3-sheet-title">' +
        '<div class="s3-sheet__head">' +
          '<div><p class="s3-sheet__eyebrow">' + S3.esc(options.eyebrow || '') + '</p><h2 id="s3-sheet-title">' + S3.esc(options.title) + '</h2></div>' +
          '<button class="s3-icon-btn" type="button" data-sheet-close aria-label="Close dialog">' + window.icon('close') + '</button>' +
        '</div>' +
        '<div class="s3-sheet__body">' + options.body + '</div>' +
        (options.footer ? '<div class="s3-sheet__foot">' + options.footer + '</div>' : '') +
      '</section>';
    app.appendChild(layer);
    layer.addEventListener('click', (event) => {
      const close = event.target.closest('[data-sheet-close]');
      if (close) S3.closeSheet(app);
    });
    layer.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.stopPropagation(); S3.closeSheet(app); }
      if (event.key === 'Tab') {
        const focusable = Array.from(layer.querySelectorAll('button, [href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')).filter((el) => !el.disabled && el.getClientRects().length);
        if (!focusable.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    });
    const focusTarget = layer.querySelector('[data-autofocus]') || layer.querySelector('.s3-sheet button, .s3-sheet [href], .s3-sheet input');
    if (focusTarget) focusTarget.focus({ preventScroll: true });
    if (options.onMount) options.onMount(layer, () => S3.closeSheet(app));
    app._sheetReturnFocus = previous;
    return layer;
  };

  S3.closeSheet = function closeSheet(app) {
    const layer = app.querySelector(':scope > .s3-sheet-layer');
    if (layer) layer.remove();
    if (app._sheetReturnFocus && typeof app._sheetReturnFocus.focus === 'function' && document.contains(app._sheetReturnFocus)) {
      app._sheetReturnFocus.focus({ preventScroll: true });
    }
    app._sheetReturnFocus = null;
  };

  S3.toast = function toast(app, message) {
    app.querySelectorAll(':scope > .s3-toast').forEach((el) => el.remove());
    const el = document.createElement('div');
    el.className = 's3-toast';
    el.setAttribute('role', 'status');
    el.textContent = message;
    app.appendChild(el);
    clearTimeout(app._toastTimer);
    app._toastTimer = setTimeout(() => el.remove(), 3200);
  };
})();
