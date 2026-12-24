/* OpenHybrid Performance (B+) — shared rendering primitives, shell, icons, overlays, charts. */
(function () {
  'use strict';
  const D = window.STUDIO3_DATA;
  const esc = (v) => S3.esc(v == null ? '' : v);
  const PF = window.PF = window.PF || {};
  Object.assign(PF, window.PF_DATA || {});
  PF.SCREENS = PF.SCREENS || {};
  PF.ACTIONS = PF.ACTIONS || {};
  PF.D = D;
  PF.esc = esc;

  // ── Icons (extend the original OpenHybrid stroke set locally) ─────────────
  const EXTRA = {
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 21V5.5Z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.5 15.5 4.2 4.2"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/><circle cx="8" cy="6" r="1.4" fill="currentColor" stroke="none"/><circle cx="16" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="11" cy="18" r="1.4" fill="currentColor" stroke="none"/>',
    star: '<path d="m12 3.6 2.6 5.3 5.9.9-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.8l5.9-.9L12 3.6Z"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3.5h16V16"/>',
    download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 16v3.5h16V16"/>',
    lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10"/>',
    wifi: '<path d="M3.5 9.5a13 13 0 0 1 17 0M6.5 13a8.6 8.6 0 0 1 11 0M9.5 16.4a4 4 0 0 1 5 0"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>',
    mapPin: '<path d="M12 21s6.5-6 6.5-11a6.5 6.5 0 1 0-13 0c0 5 6.5 11 6.5 11Z"/><circle cx="12" cy="10" r="2.2"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15l1.5-2Z"/><path d="M10 20a2.3 2.3 0 0 0 4 0"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19a6 6 0 0 1 12 0M16 11a3 3 0 1 0 0-6M17 14.5a5 5 0 0 1 4 4.5"/>',
    database: '<ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6M4.5 11.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6"/>',
    smartphone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
    heartPulse: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z"/><path d="M4.5 12h4l1.5-3 2.5 6 1.5-3h5.5"/>',
    body: '<circle cx="12" cy="4.5" r="2"/><path d="M8 9.5 12 8l4 1.5M12 8v6M8 21l4-7 4 7M9 14h6"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5ZM4 12l8 4.5 8-4.5M4 16l8 4.5 8-4.5"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="18" r="1" fill="currentColor" stroke="none"/>',
    rotate: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/>',
    arrowDown: '<path d="M12 4v16M6 14l6 6 6-6"/>',
    arrowUp: '<path d="M12 20V4M6 10l6-6 6 6"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 13v6H5V6h6"/>',
    spinners: '<path d="M12 3a9 9 0 1 0 9 9"/>',
    battery: '<rect x="3" y="8" width="16" height="9" rx="2"/><path d="M21 11v3M6 11v3h5"/>',
    compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
    award: '<circle cx="12" cy="9" r="5.5"/><path d="m8.5 13.5-1 7 4.5-2.5 4.5 2.5-1-7"/>',
    bookmark: '<path d="M6 4h12v17l-6-4-6 4V4Z"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/>',
    alert: '<path d="M12 4 3 20h18L12 4Z"/><path d="M12 10v4.5M12 17.5v.4"/>',
    infoCircle: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.4"/>',
    playCircle: '<circle cx="12" cy="12" r="8.5"/><path d="m10 8.5 5 3.5-5 3.5v-7Z" fill="currentColor" stroke="none"/>',
    skip: '<path d="m5 5 7 7-7 7V5ZM13 5l7 7-7 7V5Z" fill="currentColor" stroke="none"/>',
    plusCircle: '<circle cx="12" cy="12" r="8.5"/><path d="M12 8v8M8 12h8"/>',
    eye: '<path d="M2.8 12S6.5 5.5 12 5.5 21.2 12 21.2 12 17.5 18.5 12 18.5 2.8 12 2.8 12Z"/><circle cx="12" cy="12" r="2.8"/>',
    history: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4 9"/><path d="M4 4.5V9h4.5M12 8v4.5l3 1.7"/>',
    sync: '<path d="M20 12a8 8 0 0 1-13.6 5.7L4 15.5M4 12a8 8 0 0 1 13.6-5.7L20 8.5"/><path d="M20 3.8v4.7h-4.7M4 20.2v-4.7h4.7"/>',
    copy: '<rect x="8" y="8" width="11" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
    flag: '<path d="M6 21V4M6 4h11l-2.5 4.5L17 13H6"/>',
    watch: '<rect x="7" y="5" width="10" height="14" rx="3"/><path d="M9 5 8 2.5h8L15 5M9 19l-1 2.5h8L15 19M12 9v3l1.8 1"/>',
    spinner: '<path d="M12 3a9 9 0 1 0 9 9"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2.2-.8 2.2-1.8 0-.7-.3-1.2-.3-1.9 0-1 .8-1.8 2-1.8H18a3.8 3.8 0 0 0 3.8-3.8C21.8 6.5 17.6 3 12 3Z"/><circle cx="7.8" cy="10.2" r="1.1" fill="currentColor" stroke="none"/><circle cx="11.8" cy="7" r="1.1" fill="currentColor" stroke="none"/><circle cx="16.4" cy="8.6" r="1.1" fill="currentColor" stroke="none"/>',
    image: '<rect x="4" y="5" width="16" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="m5 17 4.5-4 3.5 3 2.5-2 4 3.5"/>',
    sparkles: '<path d="M12 3.5 13.8 8l4.5 1.8-4.5 1.8L12 16l-1.8-4.4L5.7 9.8 10.2 8 12 3.5ZM18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2ZM6 15.5l.6 1.5 1.5.6-1.5.6L6 19.8l-.6-1.6-1.5-.6 1.5-.6.6-1.5Z"/>',
    undo: '<path d="M9 7 4.5 11.5 9 16"/><path d="M4.5 11.5H14a5 5 0 0 1 0 10h-2"/>',
    reset: '<path d="M4 5v6h6"/><path d="M4.8 10A8 8 0 1 1 7 17.6"/>',
    calendarCog: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="12" cy="15" r="2.1"/><path d="M12 11.6v1M12 17.4v1"/>',
    share: '<circle cx="18" cy="5" r="2.4"/><circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="19" r="2.4"/><path d="m8.2 10.8 7.6-4.6M8.2 13.2l7.6 4.6"/>',
  };
  PF.icon = function icon(name, cls) {
    if (EXTRA[name]) {
      return '<svg class="pf-icon' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + EXTRA[name] + '</svg>';
    }
    return window.icon(name, cls ? 'pf-icon ' + cls : 'pf-icon');
  };

  PF.brandMark = function (seasonId) {
    let ornament = '';
    if (seasonId) {
      const art = PF.seasonArt && PF.seasonArt(seasonId, 'ornament');
      if (art) ornament = '<g class="pf-brandmark__season" transform="translate(19.2 1.2) scale(.3)" fill="var(--pf-season-glow, #f1cc70)" stroke="none">' + art + '</g>';
    }
    return '<svg class="pf-brandmark' + (seasonId ? ' pf-brandmark--season pf-brandmark--' + seasonId : '') + '" viewBox="0 0 28 28" width="24" height="24" aria-hidden="true" focusable="false"><rect x="4.5" y="6" width="4.6" height="16" rx="2.3" fill="currentColor"/><rect x="18.9" y="6" width="4.6" height="16" rx="2.3" fill="var(--pf-accent)"/><path d="M8.6 18.3 19.6 10.7" stroke="var(--pf-accent)" stroke-width="2.8" stroke-linecap="round" fill="none"/>' + ornament + '</svg>';
  };
  PF.brand = function (attrs, seasonId) {
    return '<span class="pf-brand"' + (attrs || '') + '>' + PF.brandMark(seasonId) + '<span class="pf-wordmark">open<span>Hybrid</span></span></span>';
  };
  PF.seasonEmpty = function (ui) {
    if (!ui || !ui.seasonId) return '';
    return '<div class="pf-empty__season">' + PF.seasonArt(ui.seasonId, 'empty') + '</div>';
  };
  PF.seasonDeco = function (ui) {
    if (!ui || !ui.seasonId || !ui.decorAllowed) return '';
    const id = ui.seasonId;
    const season = PF.season(id);
    const intensity = ui.mem.prefs.season.intensity || 'subtle';
    const animate = ui.mem.prefs.season.animations !== false;
    let snow = '';
    if (id === 'christmas' || id === 'newyear') {
      const baseFlakes = [[7,12,.5],[18,34,.75],[32,8,.55],[48,42,.7],[64,16,.5],[78,30,.8],[91,10,.6],[26,67,.45],[58,72,.5],[86,64,.55]];
      const festiveFlakes = [[12,52,.45],[38,26,.6],[52,18,.75],[68,48,.5],[82,56,.65],[95,38,.45],[6,76,.55],[44,60,.5],[72,82,.6],[28,20,.4],[98,18,.5],[56,88,.45]];
      const flakes = intensity === 'festive' ? baseFlakes.concat(festiveFlakes) : baseFlakes;
      snow = '<div class="pf-season-snow' + (animate ? ' is-animated' : '') + '">' + flakes.map((f, i) => '<span style="left:' + f[0] + '%;top:' + f[1] + '%;--sz:' + f[2] + 'rem;--dur:' + (7 + (i % 10)) + 's;--delay:-' + (i * 1.1) + 's"></span>').join('') + '</div>';
    }
    return '<div class="pf-season-layer pf-season-layer--' + id + ' is-' + intensity + (animate ? '' : ' is-static') + '" aria-hidden="true">' +
      (id !== 'halloween' ? '<div class="pf-season-ribbon">' + PF.seasonSvg(id, 'header') + '</div>' : '') +
      '<div class="pf-season-corner pf-season-corner--tl">' + PF.seasonSvg(id, 'ornament') + '</div>' +
      '<div class="pf-season-corner pf-season-corner--br">' + PF.seasonSvg(id, 'ornament') + '</div>' +
      snow + '</div>';
  };

  // ── Discipline + semantic presentation ────────────────────────────────────
  const DISC = {
    strength: { label: 'Strength', icon: 'dumbbell', cls: 'pf-c-strength' },
    running: { label: 'Running', icon: 'run', cls: 'pf-c-running' },
    conditioning: { label: 'Conditioning', icon: 'timer', cls: 'pf-c-conditioning' },
    recovery: { label: 'Recovery', icon: 'heartPulse', cls: 'pf-c-recovery' },
    mobility: { label: 'Mobility', icon: 'body', cls: 'pf-c-mobility' },
    rest: { label: 'Rest', icon: 'moon', cls: 'pf-c-muted' },
    unscheduled: { label: 'Open', icon: 'plusCircle', cls: 'pf-c-muted' },
    completed: { label: 'Completed', icon: 'checkCircle', cls: 'pf-c-done' },
    record: { label: 'Record', icon: 'award', cls: 'pf-c-record' },
    warning: { label: 'Attention', icon: 'alert', cls: 'pf-c-warning' },
    destructive: { label: 'Delete', icon: 'trash', cls: 'pf-c-danger' },
  };
  PF.disc = function (type) { return DISC[type] || DISC.strength; };
  PF.discIcon = function (type) {
    const info = PF.disc(type);
    return '<span class="pf-disc-icon ' + info.cls + '">' + PF.icon(info.icon) + '</span>';
  };
  PF.chip = function (label, tone, icon) {
    return '<span class="pf-chip' + (tone ? ' ' + tone : '') + '">' + (icon ? PF.icon(icon) : '') + esc(label) + '</span>';
  };
  PF.avatar = function (initials, size) {
    return '<span class="pf-avatar' + (size ? ' pf-avatar--' + size : '') + '" aria-hidden="true">' + esc(initials) + '</span>';
  };
  PF.statusIcon = function (type) {
    if (type === 'completed') return PF.icon('checkCircle');
    if (type === 'missed' || type === 'skipped') return PF.icon('alert');
    if (type === 'moved') return PF.icon('swap');
    if (type === 'recovery') return PF.icon('heartPulse');
    if (type === 'rest') return PF.icon('moon');
    return PF.icon('clock');
  };

  // ── Time / format ────────────────────────────────────────────────────────
  PF.fmtTime = function (sec, hours) {
    const s = Math.max(0, Math.round(sec));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), t = s % 60;
    if (h > 0 || hours) return h + ':' + String(m).padStart(2, '0') + ':' + String(t).padStart(2, '0');
    return String(m).padStart(2, '0') + ':' + String(t).padStart(2, '0');
  };

  // ── Charts ───────────────────────────────────────────────────────────────
  PF.sparkline = function (values, opts) {
    const o = Object.assign({ width: 76, height: 26, className: 'pf-spark', label: 'Trend' }, opts || {});
    const min = Math.min.apply(null, values), max = Math.max.apply(null, values);
    const span = max - min || 1;
    const coords = values.map((v, i) => ({ x: 3 + ((o.width - 6) * i) / Math.max(1, values.length - 1), y: o.height - 4 - ((v - min) / span) * (o.height - 8) }));
    const baseClass = String(o.className || 'pf-spark').split(/\s+/)[0];
    return '<svg class="' + o.className + '" viewBox="0 0 ' + o.width + ' ' + o.height + '" role="img" aria-label="' + esc(o.label) + '"><path class="' + baseClass + '__line" d="' + S3.smoothPath(coords) + '"/></svg>';
  };

  /**
   * Labelled, accessible line/area chart with focusable inspection points.
   * opts.points = [{label,value,iso?}], opts.format, opts.height, opts.width,
   * opts.className, opts.area, opts.id, opts.pointData (bool)
   */
  PF.lineChart = function (points, opts) {
    const o = Object.assign({
      width: 620, height: 236, padLeft: 42, padRight: 18, padTop: 18, padBottom: 30,
      yTicks: 4, className: 'pf-chart', label: 'Trend chart', format: (v) => String(Math.round(v * 10) / 10),
      area: true, smooth: true, xLabels: 4, inspect: true, minPad: null,
    }, opts || {});
    const values = points.map((p) => p.value);
    let min = Math.min.apply(null, values), max = Math.max.apply(null, values);
    const span0 = max - min || Math.abs(max) * 0.08 || 1;
    if (o.minPad != null) { min -= o.minPad; max += o.minPad; } else { min -= span0 * 0.18; max += span0 * 0.18; }
    if (min === max) { min -= 1; max += 1; }
    const w = o.width, h = o.height;
    const x0 = o.padLeft, x1 = w - o.padRight, y0 = o.padTop, y1 = h - o.padBottom;
    const xOf = (i) => points.length <= 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * (i / (points.length - 1));
    const yOf = (v) => y1 - ((v - min) / (max - min)) * (y1 - y0);
    const coords = points.map((p, i) => ({ x: xOf(i), y: yOf(p.value), value: p.value, label: p.label, iso: p.iso }));
    const line = o.smooth ? S3.smoothPath(coords) : coords.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join(' ');
    const area = coords.length ? line + ' L' + coords[coords.length - 1].x.toFixed(2) + ' ' + y1.toFixed(2) + ' L' + coords[0].x.toFixed(2) + ' ' + y1.toFixed(2) + ' Z' : '';
    let grid = '';
    for (let t = 0; t <= o.yTicks; t += 1) {
      const v = min + ((max - min) * t) / o.yTicks;
      const y = yOf(v).toFixed(2);
      grid += '<line class="' + o.className + '__grid" x1="' + x0 + '" y1="' + y + '" x2="' + x1 + '" y2="' + y + '"/>' +
        '<text class="' + o.className + '__ylabel" x="' + (x0 - 8) + '" y="' + (Number(y) + 4) + '" text-anchor="end">' + esc(o.format(v)) + '</text>';
    }
    const labelCount = Math.min(o.xLabels, points.length);
    let xLabels = '';
    for (let i = 0; i < labelCount; i += 1) {
      const idx = labelCount === 1 ? 0 : Math.round((i * (points.length - 1)) / (labelCount - 1));
      const p = coords[idx];
      const anchor = i === 0 ? 'start' : i === labelCount - 1 ? 'end' : 'middle';
      xLabels += '<text class="' + o.className + '__xlabel" x="' + p.x.toFixed(2) + '" y="' + (h - 8) + '" text-anchor="' + anchor + '">' + esc(points[idx].label) + '</text>';
    }
    let marks = '';
    if (o.area) marks += '<path class="' + o.className + '__area" d="' + area + '"/>';
    marks += '<path class="' + o.className + '__line" d="' + line + '"/>';
    if (o.inspect) {
      coords.forEach((p, i) => {
        marks += '<circle class="' + o.className + '__hit" cx="' + p.x.toFixed(2) + '" cy="' + p.y.toFixed(2) + '" r="11" fill="transparent" data-pf-point="' + i + '" data-value="' + esc(o.format(p.value)) + '" data-label="' + esc(p.label) + '" aria-hidden="true"/>';
        marks += '<circle class="' + o.className + '__point' + (i === coords.length - 1 ? ' is-last' : '') + '" cx="' + p.x.toFixed(2) + '" cy="' + p.y.toFixed(2) + '" r="' + (i === coords.length - 1 ? 5 : 3.6) + '" data-pf-point="' + i + '" data-value="' + esc(o.format(p.value)) + '" data-label="' + esc(p.label) + '" aria-hidden="true"/>';
      });
    } else if (coords.length) {
      const last = coords[coords.length - 1];
      marks += '<circle class="' + o.className + '__point is-last" cx="' + last.x.toFixed(2) + '" cy="' + last.y.toFixed(2) + '" r="4.5"/>';
    }
    return '<svg class="' + o.className + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(o.label) + '. Use left and right arrow keys to inspect values."' + (o.inspect ? ' tabindex="0"' : '') + ' data-pf-chart="' + esc(o.id || 'chart') + '">' +
      grid + marks + xLabels + '</svg>';
  };

  PF.arcGauge = function (score, opts) {
    const o = Object.assign({ size: 150, stroke: 9, className: 'pf-arc', label: 'Readiness ' + score + ' out of 100' }, opts || {});
    const r = 54;
    const len = Math.PI * r;
    const dash = Math.max(0, Math.min(100, score)) / 100 * len;
    return '<svg class="' + o.className + '" viewBox="0 0 160 104" role="img" aria-label="' + esc(o.label) + '"><path class="' + o.className + '__track" d="M25 90 A55 55 0 0 1 135 90" fill="none" stroke-width="' + o.stroke + '" stroke-linecap="round"/>' +
      '<path class="' + o.className + '__value" d="M25 90 A55 55 0 0 1 135 90" fill="none" stroke-width="' + o.stroke + '" stroke-linecap="round" stroke-dasharray="' + dash.toFixed(1) + ' ' + len.toFixed(1) + '"/></svg>';
  };

  PF.ring = function (percent, opts) {
    const o = Object.assign({ size: 96, stroke: 8, className: 'pf-ring', label: percent + '%' }, opts || {});
    const r = (o.size - o.stroke) / 2, c = 2 * Math.PI * r;
    const dash = Math.max(0, Math.min(100, percent)) / 100 * c;
    return '<svg class="' + o.className + '" viewBox="0 0 ' + o.size + ' ' + o.size + '" width="' + o.size + '" height="' + o.size + '" role="img" aria-label="' + esc(o.label) + '">' +
      '<circle class="' + o.className + '__track" cx="' + o.size / 2 + '" cy="' + o.size / 2 + '" r="' + r + '" fill="none" stroke-width="' + o.stroke + '"/>' +
      '<circle class="' + o.className + '__value" cx="' + o.size / 2 + '" cy="' + o.size / 2 + '" r="' + r + '" fill="none" stroke-width="' + o.stroke + '" stroke-linecap="round" stroke-dasharray="' + dash.toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 ' + o.size / 2 + ' ' + o.size / 2 + ')"/>' +
      '</svg>';
  };

  PF.bodyMap = function (summary) {
    // Original schematic anatomical map (front/back) using accent intensity for muscle load.
    const loads = {};
    (summary || []).forEach((m) => { loads[m.group] = m.pct || 0; });
    const max = Math.max.apply(null, [1].concat(Object.values(loads)));
    const fill = (name) => {
      const pct = loads[name] || 0;
      const op = pct ? (0.28 + 0.68 * (pct / max)).toFixed(2) : '0.10';
      return 'fill="var(--pf-accent)" fill-opacity="' + op + '"';
    };
    const region = (name, shape, label) => '<g data-region="' + esc(name) + '"><title>' + esc(label || name) + '</title>' + shape + '</g>';
    return '<svg class="pf-bodymap" viewBox="0 0 224 170" role="img" aria-label="Muscle focus over the last 4 weeks: ' + esc((summary || []).map((m) => m.group + ' ' + m.pct + '%').join(', ')) + '">' +
      '<g class="pf-bodymap__outline">' +
        '<circle cx="57" cy="16" r="10" fill="none"/><path d="M47 32c0-5 4-9 10-9s10 4 10 9l9 8-5 18 5 27h-8l-2 34h-8l-2-34h-4l-2 34h-8l-2-34H38l5-27-5-18 9-8Z" fill="none"/>' +
        '<circle cx="167" cy="16" r="10" fill="none"/><path d="M157 32c0-5 4-9 10-9s10 4 10 9l9 8-5 18 5 27h-8l-2 34h-8l-2-34h-4l-2 34h-8l-2-34h-8l5-27-5-18 9-8Z" fill="none"/>' +
      '</g>' +
      region('Shoulders', '<rect x="42" y="32" width="11" height="9" rx="4" ' + fill('Shoulders') + '/><rect x="89" y="32" width="11" height="9" rx="4" ' + fill('Shoulders') + '/><rect x="152" y="32" width="11" height="9" rx="4" ' + fill('Shoulders') + '/><rect x="199" y="32" width="11" height="9" rx="4" ' + fill('Shoulders') + '/>') +
      region('Chest', '<rect x="55" y="38" width="22" height="17" rx="6" ' + fill('Chest') + '/><rect x="80" y="38" width="22" height="17" rx="6" ' + fill('Chest') + '/>') +
      region('Back', '<rect x="163" y="40" width="21" height="23" rx="6" ' + fill('Back') + '/><rect x="188" y="40" width="21" height="23" rx="6" ' + fill('Back') + '/>') +
      region('Triceps', '<rect x="30" y="51" width="11" height="23" rx="4" ' + fill('Triceps') + '/><rect x="99" y="39" width="10" height="19" rx="4" ' + fill('Triceps') + '/>') +
      region('Trend', '<rect x="48" y="58" width="17" height="25" rx="5" ' + fill('Triceps') + '/><rect x="101" y="58" width="10" height="25" rx="4" ' + fill('Biceps') + '/>') +
      region('Core', '<rect x="66" y="58" width="25" height="27" rx="6" ' + fill('Quadriceps') + '/>') +
      region('Glutes', '<rect x="162" y="65" width="22" height="15" rx="6" ' + fill('Glutes') + '/><rect x="186" y="65" width="22" height="15" rx="6" ' + fill('Glutes') + '/>') +
      region('Hamstrings', '<rect x="166" y="84" width="17" height="34" rx="6" ' + fill('Hamstrings') + '/><rect x="187" y="84" width="17" height="34" rx="6" ' + fill('Hamstrings') + '/>') +
      region('Quadriceps', '<rect x="48" y="88" width="18" height="34" rx="6" ' + fill('Quadriceps') + '/><rect x="69" y="88" width="18" height="34" rx="6" ' + fill('Quadriceps') + '/>') +
      '<text class="pf-bodymap__label" x="66" y="164" text-anchor="middle">Front</text><text class="pf-bodymap__label" x="177" y="164" text-anchor="middle">Back</text>' +
    '</svg>';
  };

  // ── Navigation metadata ──────────────────────────────────────────────────
  const SCREEN_META = {
    home: { label: 'Home', parent: 'home', focused: false },
    train: { label: 'Train', parent: 'train', focused: false },
    active: { label: 'Active workout', parent: 'train', focused: true },
    progress: { label: 'Progress', parent: 'progress', focused: false },
    plans: { label: 'Plans', parent: 'plans', focused: false },
    history: { label: 'Activity History', parent: 'progress', focused: false, back: { label: 'Progress', screen: 'progress' } },
    'strength-detail': { label: 'Strength activity', parent: 'progress', focused: false, back: { label: 'History', screen: 'history' } },
    'running-detail': { label: 'Running activity', parent: 'progress', focused: false, back: { label: 'History', screen: 'history' } },
    library: { label: 'Exercise Library', parent: 'train', focused: false, back: { label: 'Train', screen: 'train' } },
    'exercise-detail': { label: 'Exercise detail', parent: 'train', focused: false, back: { label: 'Library', screen: 'library' } },
    recovery: { label: 'Recovery', parent: 'home', focused: false, back: { label: 'Home', screen: 'home' } },
    'recovery-metric': { label: 'Recovery metric', parent: 'home', focused: false, back: { label: 'Recovery', screen: 'recovery' } },
    checkin: { label: 'Daily check-in', parent: 'home', focused: false, back: { label: 'Home', screen: 'home' } },
    settings: { label: 'Settings', parent: 'home', focused: false, back: { label: 'Home', screen: 'home' } },
    profile: { label: 'Profile', parent: 'home', focused: false, back: { label: 'Settings', screen: 'settings' } },
    connected: { label: 'Connected apps', parent: 'home', focused: false, back: { label: 'Settings', screen: 'settings' } },
    backup: { label: 'Backup & restore', parent: 'home', focused: false, back: { label: 'Settings', screen: 'settings' } },
    'run-live': { label: 'Active GPS run', parent: 'train', focused: true, back: { label: 'Home', screen: 'home' } },
    finish: { label: 'Workout review', parent: 'train', focused: true },
    share: { label: 'Share Studio', parent: 'train', focused: true, back: { label: 'Review', screen: 'finish' } },
    'program-editor': { label: 'Program editor', parent: 'plans', focused: false, back: { label: 'Plans', screen: 'plans' } },
    onboarding: { label: 'Welcome', parent: null, focused: true },
    components: { label: 'Component kit', parent: 'home', focused: false, back: { label: 'Settings', screen: 'settings' } },
    appearance: { label: 'Appearance & Personalisation', parent: 'settings', focused: false, back: { label: 'Settings', screen: 'settings' } },
    'home-customise': { label: 'Customise Home', parent: 'settings', focused: false, back: { label: 'Appearance', screen: 'appearance' } },
    icons: { label: 'App icon', parent: 'settings', focused: false, back: { label: 'Appearance', screen: 'appearance' } },
    seasons: { label: 'Seasonal themes', parent: 'settings', focused: false, back: { label: 'Appearance', screen: 'appearance' } },
    analytics: { label: 'Analytics detail', parent: 'progress', focused: false, back: { label: 'Progress', screen: 'progress' } },
  };
  PF.SCREEN_META = SCREEN_META;
  PF.screenMeta = function (screen) { return SCREEN_META[screen] || SCREEN_META.home; };
  PF.navItems = [
    { id: 'home', label: 'Home', icon: 'home' },
    { id: 'train', label: 'Train', icon: 'dumbbell' },
    { id: 'progress', label: 'Progress', icon: 'chart' },
    { id: 'plans', label: 'Plans', icon: 'calendar' },
  ];
  PF.secondaryNav = [
    { id: 'history', label: 'History', icon: 'history' },
    { id: 'recovery', label: 'Recovery', icon: 'heartPulse' },
    { id: 'library', label: 'Exercise library', icon: 'book' },
    { id: 'settings', label: 'Settings', icon: 'settings' },
  ];

  function railClass(ui) { return 'pf-rail' + (ui.mem.railCollapsed ? ' is-collapsed' : ''); }
  function activeFor(ui, id) {
    return PF.screenMeta(ui.screen).parent === id ? ' aria-current="page"' : '';
  }
  PF.rail = function (ui) {
    const primary = PF.navItems.map((n) =>
      '<button type="button" class="pf-rail__item" data-pf-nav="' + n.id + '"' + activeFor(ui, n.id) + ' aria-label="' + esc(n.label) + '">' + PF.icon(n.icon) + '<span>' + esc(n.label) + '</span></button>'
    ).join('');
    const secondary = PF.secondaryNav.map((n) =>
      '<button type="button" class="pf-rail__item pf-rail__item--secondary" data-pf-nav="' + n.id + '"' + activeFor(ui, n.id) + ' aria-label="' + esc(n.label) + '">' + PF.icon(n.icon) + '<span>' + esc(n.label) + '</span></button>'
    ).join('');
    const p = ui.mem.profile || PF.profile;
    return '<nav class="' + railClass(ui) + '" aria-label="Primary navigation">' +
      '<div class="pf-rail__top"><button type="button" class="pf-rail__brand" data-pf-nav="home" aria-label="OpenHybrid home">' + PF.brandMark(ui.brandSeason) + '<span class="pf-wordmark">open<span>Hybrid</span></span></button>' +
        '<button type="button" class="pf-rail__collapse" data-pf-action="rail-toggle" aria-label="' + (ui.mem.railCollapsed ? 'Expand sidebar' : 'Collapse sidebar') + '" aria-expanded="' + (!ui.mem.railCollapsed) + '">' + PF.icon(ui.mem.railCollapsed ? 'chevronRight' : 'chevronLeft') + '</button></div>' +
      '<div class="pf-rail__nav">' + primary + '</div>' +
      '<div class="pf-rail__sep" aria-hidden="true"></div>' +
      '<div class="pf-rail__nav pf-rail__nav--secondary">' + secondary + '</div>' +
      '<div class="pf-rail__foot">' +
        '<button type="button" class="pf-rail__profile" data-pf-nav="profile" aria-label="Open athlete profile">' + PF.avatar(p.initials) + '<span class="pf-rail__profiletext"><strong>' + esc(p.name) + '</strong><small>Week ' + D.athlete.week + ' of ' + D.athlete.totalWeeks + ' · ' + esc(D.athlete.block) + '</small></span></button>' +
      '</div>' +
    '</nav>';
  };

  PF.topbar = function (ui) {
    const p = ui.mem.profile || PF.profile;
    return '<header class="pf-topbar">' +
      '<button type="button" class="pf-topbar__brand" data-pf-nav="home" aria-label="OpenHybrid home">' + PF.brandMark(ui.brandSeason) + '<span class="pf-wordmark">open<span>Hybrid</span></span></button>' +
      '<div class="pf-topbar__actions">' +
        '<button type="button" class="pf-iconbtn" data-pf-nav="library" aria-label="Exercise library">' + PF.icon('book') + '</button>' +
        '<button type="button" class="pf-iconbtn" data-pf-nav="settings" aria-label="Settings">' + PF.icon('settings') + '</button>' +
        '<button type="button" class="pf-topbar__avatar" data-pf-nav="profile" aria-label="Open profile for ' + esc(p.name) + '">' + PF.avatar(p.initials) + '</button>' +
      '</div>' +
    '</header>';
  };

  PF.dock = function (ui) {
    return '<nav class="pf-dock" aria-label="Mobile primary navigation">' + PF.navItems.map((n) =>
      '<button type="button" class="pf-dock__item" data-pf-nav="' + n.id + '"' + activeFor(ui, n.id) + '>' + PF.icon(n.icon) + '<span>' + esc(n.label) + '</span></button>'
    ).join('') + '</nav>';
  };

  PF.shell = function (ui, content, opts) {
    const o = opts || {};
    const meta = PF.screenMeta(ui.screen);
    const isFocusMode = !!(ui.mem.active && ui.mem.active.focusMode && ui.screen === 'active');
    const hideRail = o.rail === false || (ui.screen === 'active' && isFocusMode);
    const showDock = o.dock !== false && !meta.focused;
    const showTopbar = o.topbar !== false && !meta.focused;
    return '<div class="pf-app' + (isFocusMode ? ' is-focus-mode' : '') + (ui.keyboardOpen ? ' is-keyboard-open' : '') + (ui.decorAllowed && ui.seasonId ? ' has-season has-season--' + ui.seasonId : '') + (o.appClass ? ' ' + o.appClass : '') + '" data-theme="' + ui.theme + '" data-accent="' + ui.accentId + '" data-appearance-mode="' + ui.rawTheme + '" data-surface-style="' + ui.surfaceStyle + '" data-screen="' + ui.screen + '" data-season="' + (ui.decorAllowed && ui.seasonId ? ui.seasonId : '') + '"' + '>' +
      PF.seasonDeco(ui) +
      (hideRail ? '' : PF.rail(ui)) +
      '<div class="pf-main">' +
        (showTopbar ? PF.topbar(ui) : '') +
        '<div class="pf-scroll' + (showTopbar ? ' has-topbar' : '') + (showDock ? ' has-dock' : '') + (ui.screen === 'active' ? ' pf-scroll--active' : '') + (ui.screen === 'run-live' || ui.screen === 'share' || ui.screen === 'finish' || ui.screen === 'onboarding' ? ' pf-scroll--focus' : '') + '" tabindex="-1">' + content + '</div>' +
        (showDock ? PF.dock(ui) : '') +
        (o.floating || '') +
      '</div>' +
    '</div>';
  };

  // ── Common component fragments ───────────────────────────────────────────
  PF.pageHead = function (ui, opts) {
    const o = opts || {};
    const meta = PF.screenMeta(ui.screen);
    const back = o.back === false ? null : (o.back || meta.back);
    const backHtml = back ? '<button type="button" class="pf-back" data-pf-nav="' + esc(back.screen) + '">' + PF.icon('chevronLeft') + '<span>' + esc(back.label) + '</span></button>' : '';
    return '<header class="pf-pagehead' + (o.row ? ' pf-pagehead--row' : '') + '">' +
      '<div class="pf-pagehead__main">' + backHtml +
        (o.eyebrow ? '<p class="pf-eyebrow">' + esc(o.eyebrow) + '</p>' : '') +
        '<h1>' + esc(o.title) + '</h1>' +
        (o.sub ? '<p class="pf-sub">' + o.sub + '</p>' : '') +
      '</div>' +
      (o.actions ? '<div class="pf-pagehead__actions">' + o.actions + '</div>' : '') +
    '</header>';
  };

  PF.statTile = function (o) {
    // o: {label,value,delta,tone,icon,color,spark,note,action,screen}
    const inner = '<span class="pf-stat__label">' + (o.icon ? PF.icon(o.icon) : '') + esc(o.label) + '</span>' +
      '<strong class="pf-stat__value">' + esc(o.value) + '</strong>' +
      (o.foot ? '<span class="pf-stat__foot">' + o.foot + '</span>' : '') +
      (o.spark ? PF.sparkline(o.spark, { className: 'pf-spark ' + (o.color || ''), label: o.label + ' trend' }) : '');
    if (o.action) return '<button type="button" class="pf-stat" data-pf-action="' + o.action + '"' + (o.screen ? ' data-screen="' + o.screen + '"' : '') + '>' + inner + '</button>';
    return '<div class="pf-stat">' + inner + '</div>';
  };

  // ── Overlays: sheets, dialogs, menus, toasts ─────────────────────────────
  let overlaySeq = 0;
  function mountOverlay(ui, html, kind, onMount) {
    const app = ui.app;
    const layer = document.createElement('div');
    layer.className = 'pf-overlay-layer pf-overlay-layer--' + kind;
    layer.innerHTML = html;
    app.appendChild(layer);
    ui.overlays.push(layer);
    const prevFocus = document.activeElement;
    layer._returnFocus = prevFocus;
    layer.addEventListener('click', (event) => {
      if (event.target.closest('[data-pf-close]')) { event.preventDefault(); closeTopOverlay(ui); }
      const backdrop = event.target.classList && event.target.classList.contains('pf-scrim');
      if (backdrop) closeTopOverlay(ui);
      const item = event.target.closest('[data-pf-menu-item]');
      if (item && layer._menuItems) {
        const idx = Number(item.dataset.pfMenuItem);
        const def = layer._menuItems[idx];
        closeTopOverlay(ui);
        if (def && def.onSelect) def.onSelect();
      }
    });
    layer.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeTopOverlay(ui); return; }
      if (event.key === 'Tab') {
        const focusables = Array.from(layer.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter((el) => !el.disabled && el.getClientRects().length);
        if (!focusables.length) return;
        const first = focusables[0], last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    });
    if (onMount) onMount(layer);
    const focusable = layer.querySelector('[data-autofocus], .pf-sheet__close, button, [href], input, select, textarea');
    if (focusable) focusable.focus({ preventScroll: true });
    return layer;
  }
  function closeTopOverlay(ui) {
    const layer = ui.overlays.pop();
    if (!layer) return;
    const ret = layer._returnFocus;
    layer.remove();
    if (ret && document.contains(ret) && typeof ret.focus === 'function') ret.focus({ preventScroll: true });
  }
  PF.closeOverlays = function (ui) {
    while (ui.overlays.length) closeTopOverlay(ui);
  };
  PF.openSheet = function (ui, opts) {
    const o = opts || {};
    overlaySeq += 1;
    const titleId = 'pf-sheet-title-' + overlaySeq;
    const sizeClass = o.size ? ' pf-sheet--' + o.size : '';
    const html = '<div class="pf-scrim" data-pf-close></div>' +
      '<section class="pf-sheet' + sizeClass + '" role="dialog" aria-modal="true" aria-labelledby="' + titleId + '">' +
        '<div class="pf-sheet__head">' +
          '<div><p class="pf-eyebrow">' + esc(o.eyebrow || '') + '</p><h2 id="' + titleId + '">' + esc(o.title || '') + '</h2>' + (o.sub ? '<p class="pf-sub">' + o.sub + '</p>' : '') + '</div>' +
          '<button type="button" class="pf-iconbtn pf-sheet__close" data-pf-close aria-label="Close dialog">' + PF.icon('close') + '</button>' +
        '</div>' +
        '<div class="pf-sheet__body">' + (o.body || '') + '</div>' +
        (o.footer ? '<div class="pf-sheet__foot">' + o.footer + '</div>' : '') +
      '</section>';
    return mountOverlay(ui, html, 'sheet', o.onMount);
  };
  PF.openMenu = function (ui, opts) {
    const o = opts || {};
    const titleId = 'pf-menu-title-' + (++overlaySeq);
    const items = o.items || [];
    const rows = items.map((it, i) => '<button type="button" class="pf-menu__item' + (it.danger ? ' pf-menu__item--danger' : '') + '" data-pf-menu-item="' + i + '"' + (it.disabled ? ' disabled' : '') + '>' + (it.icon ? PF.icon(it.icon) : '') + '<span><strong>' + esc(it.label) + '</strong>' + (it.desc ? '<small>' + esc(it.desc) + '</small>' : '') + '</span>' + (it.trailing ? '<em>' + esc(it.trailing) + '</em>' : '') + '</button>').join('');
    const html = '<div class="pf-scrim" data-pf-close></div><section class="pf-menu" role="dialog" aria-modal="true" aria-labelledby="' + titleId + '">' +
      '<div class="pf-menu__head"><h2 id="' + titleId + '">' + esc(o.title || 'Options') + '</h2><button type="button" class="pf-iconbtn" data-pf-close aria-label="Close menu">' + PF.icon('close') + '</button></div>' +
      '<div class="pf-menu__list">' + rows + '</div></section>';
    const layer = mountOverlay(ui, html, 'menu');
    layer._menuItems = items;
    return layer;
  };
  PF.openDialog = function (ui, opts) {
    const o = opts || {};
    const titleId = 'pf-dialog-title-' + (++overlaySeq);
    const html = '<div class="pf-scrim" data-pf-close></div><section class="pf-dialog" role="alertdialog" aria-modal="true" aria-labelledby="' + titleId + '">' +
      '<div class="pf-dialog__icon' + (o.tone === 'danger' ? ' pf-c-danger' : ' pf-c-accent') + '">' + PF.icon(o.icon || (o.tone === 'danger' ? 'alert' : 'infoCircle')) + '</div>' +
      '<h2 id="' + titleId + '">' + esc(o.title || 'Are you sure?') + '</h2>' +
      '<p>' + (o.message || '') + '</p>' +
      (o.body || '') +
      '<div class="pf-dialog__actions">' +
        '<button type="button" class="pf-btn pf-btn--ghost" data-pf-close>' + esc(o.cancelLabel || 'Cancel') + '</button>' +
        '<button type="button" class="pf-btn ' + (o.tone === 'danger' ? 'pf-btn--danger' : 'pf-btn--primary') + '" data-pf-dialog-confirm>' + esc(o.confirmLabel || 'Confirm') + '</button>' +
      '</div></section>';
    const layer = mountOverlay(ui, html, 'dialog');
    const confirm = layer.querySelector('[data-pf-dialog-confirm]');
    if (confirm) confirm.addEventListener('click', () => {
      closeTopOverlay(ui);
      if (o.onConfirm) o.onConfirm();
    });
    return layer;
  };
  PF.toast = function (ui, message, tone, action) {
    clearTimeout(ui._toastTimer);
    queueMicrotask(() => {
      const app = document.querySelector('#prototypeMount .pf-app') || (ui.app && ui.app.isConnected ? ui.app : null);
      if (!app) return;
      app.querySelectorAll(':scope > .pf-toast').forEach((node) => node.remove());
      const el = document.createElement('div');
      el.className = 'pf-toast' + (tone ? ' pf-toast--' + tone : '') + (action ? ' pf-toast--action' : '');
      el.setAttribute('role', 'status');
      el.innerHTML = PF.icon(tone === 'error' ? 'alert' : tone === 'danger' ? 'trash' : 'checkCircle') + '<span>' + esc(message) + '</span>' + (action ? '<button type="button" class="pf-toast__action" data-pf-toast-action>' + esc(action.label || 'Undo') + '</button>' : '');
      app.appendChild(el);
      const host = app.closest('.s3-app') || app;
      const liveUi = host._pfUi || ui;
      if (liveUi._toastTimer) clearTimeout(liveUi._toastTimer);
      liveUi._toastAction = action || null;
      requestAnimationFrame(() => el.classList.add('is-visible'));
      liveUi._toastTimer = setTimeout(() => { el.classList.remove('is-visible'); setTimeout(() => el.remove(), 180); }, action ? 5200 : 3200);
    });
  };

  PF.emptyState = function (opts, ui) {
    const o = opts || {};
    return '<div class="pf-empty">' + (o.seasonArt !== false && ui ? PF.seasonEmpty(ui) : '') + '<span class="pf-empty__icon">' + PF.icon(o.icon || 'infoCircle') + '</span>' +
      '<h3>' + esc(o.title || 'Nothing here yet') + '</h3><p>' + (o.body || '') + '</p>' + (o.action || '') + '</div>';
  };
  PF.skeleton = function (lines) {
    return '<div class="pf-skeleton" aria-hidden="true">' + Array.from({ length: lines || 3 }, (_, i) => '<span style="width:' + (90 - i * 14) + '%"></span>').join('') + '</div>';
  };
  PF.switch = function (label, checked, attrs, hint) {
    return '<label class="pf-switchrow"><span><strong>' + esc(label) + '</strong>' + (hint ? '<small>' + esc(hint) + '</small>' : '') + '</span><span class="pf-switch"><input type="checkbox"' + (checked ? ' checked' : '') + (attrs || '') + '><span class="pf-switch__track" aria-hidden="true"><span class="pf-switch__thumb"></span></span></span></label>';
  };
  PF.actionButton = function (label, action, opts) {
    const o = opts || {};
    return '<button type="button" class="' + (o.cls || 'pf-btn pf-btn--ghost') + '" data-pf-action="' + esc(action) + '"' + (o.attrs || '') + '>' + (o.icon ? PF.icon(o.icon) : '') + esc(label) + '</button>';
  };
})();
