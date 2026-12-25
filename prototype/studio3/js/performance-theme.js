/* OpenHybrid Performance (B+) — appearance, accent and contrast token engine.
 * Phase B.1: centralised derivation of accessible semantic tokens for any valid
 * RGB accent across light, dark and AMOLED appearances and neutral/tinted
 * surfaces. The original chosen colour is preserved separately and never
 * injected directly as the action / text colour.
 */
(function () {
  'use strict';
  const PF = window.PF = window.PF || {};

  PF.PALETTES = [
    { id: 'teal', name: 'OpenHybrid Teal', hex: '#3dd6b4', default: true },
    { id: 'blue', name: 'Performance Blue', hex: '#4da3ff' },
    { id: 'violet', name: 'Violet', hex: '#8b6cf6' },
    { id: 'sunset', name: 'Sunset Orange', hex: '#f07a3f' },
    { id: 'crimson', name: 'Crimson', hex: '#e03d52' },
    { id: 'forest', name: 'Forest Green', hex: '#2e9e67' },
    { id: 'rose', name: 'Rose', hex: '#e5679b' },
    { id: 'amber', name: 'Amber', hex: '#e2a12e' },
    { id: 'ice', name: 'Ice Blue', hex: '#63c6e8' },
    { id: 'indigo', name: 'Indigo', hex: '#5b6cf0' },
    { id: 'lime', name: 'Lime', hex: '#9dcc43' },
    { id: 'mono', name: 'Monochrome', hex: '#8a9290' },
    { id: 'custom', name: 'Custom', hex: null },
  ];
  PF.APPEARANCE_MODES = [
    { id: 'system', label: 'Follow system', hint: 'Uses the device light/dark setting' },
    { id: 'light', label: 'Light', hint: 'Warm paper surfaces' },
    { id: 'dark', label: 'Dark', hint: 'Charcoal surfaces' },
    { id: 'black', label: 'AMOLED black', hint: 'True black primary background' },
  ];
  PF.SURFACE_STYLES = [
    { id: 'neutral', label: 'Neutral' },
    { id: 'tinted', label: 'Subtle accent tint' },
  ];
  PF.DEFAULT_PREFS = {
    appearance: { mode: 'system', accent: 'teal', customHex: '', surfaceStyle: 'neutral', recent: [] },
    home: {
      readinessMode: 'auto',
      metrics: ['volume', 'sessions', 'running', 'load'],
      sections: ['week', 'coaching', 'recovery', 'performance', 'recent'],
      hidden: [],
    },
    appIcon: 'original',
    season: {
      mode: 'off', theme: 'christmas', accentOverride: true, intensity: 'subtle',
      animations: true, showDuringWorkouts: false, birthdayEnabled: false, preview: null,
    },
  };
  PF.clonePrefs = function (prefs) { return JSON.parse(JSON.stringify(prefs || PF.DEFAULT_PREFS)); };

  // ── Colour utilities ─────────────────────────────────────────────────────
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  function parseHex(value) {
    let hex = String(value || '').trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(hex)) hex = hex.split('').map((c) => c + c).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  }
  function toHex(rgb) { return '#' + rgb.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join(''); }
  function normalizeHex(value) { const rgb = parseHex(value); return rgb ? toHex(rgb) : null; }
  function mix(a, b, amount) { const t = clamp(amount, 0, 1); return [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t); }
  function rgba(rgb, alpha) { return 'rgba(' + Math.round(rgb[0]) + ', ' + Math.round(rgb[1]) + ', ' + Math.round(rgb[2]) + ', ' + alpha + ')'; }
  function luminance(rgb) {
    const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  }
  function contrastRgb(a, b) { const la = luminance(a), lb = luminance(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); }
  function contrastHex(a, b) { const ra = parseHex(a), rb = parseHex(b); return ra && rb ? contrastRgb(ra, rb) : 0; }
  function rgbToHsl(rgb) {
    const r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
    return { h, s, l };
  }
  function hslToRgb(h, s, l) {
    if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
    const hue = (p, q, t) => {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return [Math.round(hue(p, q, h + 1 / 3) * 255), Math.round(hue(p, q, h) * 255), Math.round(hue(p, q, h - 1 / 3) * 255)];
  }
  function ensureReadable(hex, backgrounds, ratio, prefer) {
    const fg = parseHex(hex) || [128, 128, 128];
    const bgs = backgrounds.map((b) => parseHex(b) || [0, 0, 0]);
    const score = (rgb) => Math.min.apply(null, bgs.map((b) => contrastRgb(rgb, b)));
    if (score(fg) >= ratio) return toHex(fg);
    const hsl = rgbToHsl(fg);
    let best = null;
    for (let i = 0; i <= 100; i += 1) {
      const l = i / 100;
      const c = hslToRgb(hsl.h, hsl.s, l);
      const sc = score(c);
      if (sc >= ratio + 0.02) {
        let dist = Math.abs(l - hsl.l);
        if (prefer === 'light' && l < hsl.l) dist += 0.2;
        if (prefer === 'dark' && l > hsl.l) dist += 0.2;
        if (!best || dist < best.dist) best = { rgb: c, dist };
      }
    }
    if (best) return toHex(best.rgb);
    for (let i = 0; i <= 100; i += 1) {
      const l = i / 100;
      const c = hslToRgb(hsl.h, Math.min(hsl.s, 0.12), l);
      if (score(c) >= ratio + 0.02) {
        const dist = Math.abs(l - hsl.l);
        if (!best || dist < best.dist) best = { rgb: c, dist };
      }
    }
    if (best) return toHex(best.rgb);
    return score([0, 0, 0]) >= score([255, 255, 255]) ? '#000000' : '#ffffff';
  }
  function pickAction(baseRgb, surfaces, prefer, preferWhiteInk) {
    const bgs = [surfaces.bg, surfaces.bg2, surfaces.panel, surfaces.panel2].map((h) => parseHex(h));
    const white = [255, 255, 255], dark = [9, 13, 12];
    const hsl = rgbToHsl(baseRgb);
    // Named light accents prefer a deeper fill with white ink when that remains
    // accessible; arbitrary custom colours keep automatic foreground contrast.
    if (preferWhiteInk) {
      let whiteBest = null;
      for (let i = Math.round(hsl.l * 100); i >= 0; i -= 1) {
        const l = i / 100;
        const rgb = hslToRgb(hsl.h, hsl.s, l);
        const minBg = Math.min.apply(null, bgs.map((b) => contrastRgb(rgb, b)));
        const wc = contrastRgb(rgb, white);
        if (minBg >= 3.05 && wc >= 4.65) { whiteBest = { rgb, ink: white }; break; }
      }
      if (whiteBest) return { bg: toHex(whiteBest.rgb), ink: '#ffffff', inkRgb: white };
    }
    let best = null;
    const consider = (rgb, l, sat) => {
      const minBg = Math.min.apply(null, bgs.map((b) => contrastRgb(rgb, b)));
      if (minBg < 3.05) return;
      const wc = contrastRgb(rgb, white), dc = contrastRgb(rgb, dark);
      const ink = wc >= dc ? white : dark;
      const inkContrast = Math.max(wc, dc);
      if (inkContrast < 4.65) return;
      let dist = Math.abs(l - hsl.l);
      if (prefer === 'light' && l > hsl.l) dist += 0.22;
      if (prefer === 'dark' && l < hsl.l) dist += 0.22;
      if (!best || dist < best.dist) best = { rgb, ink, dist, minBg, inkContrast };
    };
    let saturatedBest = null;
    for (let i = 0; i <= 100; i += 1) {
      const l = i / 100;
      const before = best;
      consider(hslToRgb(hsl.h, hsl.s, l), l, hsl.s);
      if (best && best !== before) saturatedBest = best;
    }
    if (saturatedBest) return { bg: toHex(saturatedBest.rgb), ink: toHex(saturatedBest.ink), inkRgb: saturatedBest.ink };
    for (let i = 0; i <= 100; i += 1) {
      const l = i / 100;
      consider(hslToRgb(hsl.h, Math.min(hsl.s, 0.18), l), l, Math.min(hsl.s, 0.18));
    }
    if (best) return { bg: toHex(best.rgb), ink: toHex(best.ink), inkRgb: best.ink };
    const isLightBg = luminance(bgs[0]) > 0.4;
    return isLightBg ? { bg: '#111514', ink: '#ffffff', inkRgb: white } : { bg: '#f4f7f6', ink: '#0c1110', inkRgb: dark };
  }

  const SEMANTIC = {
    dark: {
      strength: '#b197fc', running: '#4cc9f0', conditioning: '#ffb454', recovery: '#65e6a5', mobility: '#f2a6c8',
      done: '#65e6a5', warning: '#ffc56b', record: '#f6c453', danger: '#ff8585',
    },
    light: {
      strength: '#6741c7', running: '#0b6e9e', conditioning: '#8a5600', recovery: '#0a7a54', mobility: '#a53268',
      done: '#0a7a54', warning: '#7f5200', record: '#7a4e00', danger: '#b3261e',
    },
    black: {
      strength: '#b79fff', running: '#5fd1f5', conditioning: '#ffbe66', recovery: '#6ceba9', mobility: '#f6b1ce',
      done: '#6ceba9', warning: '#ffce7d', record: '#f9cc61', danger: '#ff9292',
    },
  };
  const BASE_SURFACES = {
    'teal:dark': { bg: '#0e1211', bg2: '#121816', panel: '#151c1a', panel2: '#1b2421', panel3: '#24312c', line: '#293a34', line2: '#3a5048', ink: '#f1f6f3', muted: '#9db0a8', faint: '#7c9088' },
    'blue:dark': { bg: '#080e17', bg2: '#0b1320', panel: '#101a27', panel2: '#162334', panel3: '#1d2f44', line: '#263b53', line2: '#365273', ink: '#eff6ff', muted: '#98aec8', faint: '#738ca8' },
    'generic:dark': { bg: '#0e1112', bg2: '#121718', panel: '#161c1d', panel2: '#1d2526', panel3: '#273132', line: '#2c393a', line2: '#3b4d4e', ink: '#f1f6f5', muted: '#9fb2b0', faint: '#7e9290' },
    'teal:light': { bg: '#f2f7f5', bg2: '#eaf2ef', panel: '#ffffff', panel2: '#edf4f1', panel3: '#dfeae5', line: '#d0e0da', line2: '#b5cbc3', ink: '#10211c', muted: '#4f6861', faint: '#576d65' },
    'blue:light': { bg: '#eef3f9', bg2: '#e6eef8', panel: '#ffffff', panel2: '#ebf2fa', panel3: '#dde8f4', line: '#c9d9ea', line2: '#aec4dc', ink: '#0d1a2a', muted: '#4e6279', faint: '#586e83' },
    'generic:light': { bg: '#f2f6f5', bg2: '#eaf1ef', panel: '#ffffff', panel2: '#edf4f2', panel3: '#dfeae7', line: '#d0dfda', line2: '#b4cbc4', ink: '#10211e', muted: '#4f6862', faint: '#586f69' },
    'teal:black': { bg: '#000000', bg2: '#040706', panel: '#080d0b', panel2: '#0f1613', panel3: '#16211d', line: '#1b2a24', line2: '#293d35', ink: '#f2faf7', muted: '#9bb3aa', faint: '#7a948a' },
    'blue:black': { bg: '#000000', bg2: '#03060c', panel: '#070c15', panel2: '#0c1523', panel3: '#122035', line: '#1a2c46', line2: '#284062', ink: '#eff7ff', muted: '#96afcc', faint: '#738fae' },
    'generic:black': { bg: '#000000', bg2: '#050707', panel: '#090c0c', panel2: '#101515', panel3: '#181f1f', line: '#1e2929', line2: '#2b3a3a', ink: '#f3f8f8', muted: '#9eb2b1', faint: '#7c9391' },
  };
  PF.baseSurfaces = function (mode, surfaceStyle, accentId, rawAccent) {
    const family = accentId === 'teal' ? 'teal' : accentId === 'blue' ? 'blue' : 'generic';
    const base = Object.assign({}, BASE_SURFACES[family + ':' + mode] || BASE_SURFACES['generic:' + mode]);
    if (surfaceStyle !== 'tinted') return base;
    const accent = parseHex(rawAccent) || [128, 128, 128];
    const pct = mode === 'light' ? { bg: 0.030, bg2: 0.040, panel: 0.016, panel2: 0.045, panel3: 0.070, line: 0.10, line2: 0.16 } : { bg: 0.030, bg2: 0.038, panel: 0.045, panel2: 0.060, panel3: 0.080, line: 0.14, line2: 0.20 };
    const out = Object.assign({}, base);
    ['bg', 'bg2', 'panel', 'panel2', 'panel3', 'line', 'line2'].forEach((key) => {
      const b = parseHex(base[key]);
      if (b) out[key] = toHex(mix(b, accent, pct[key]));
    });
    return out;
  };

  PF.derivePalette = function (rawAccentHex, mode, opts) {
    const o = opts || {};
    const accentId = o.accentId || 'custom';
    const surfaceStyle = o.surfaceStyle || 'neutral';
    const rgb = parseHex(rawAccentHex) || parseHex('#3dd6b4');
    const surfaces = PF.baseSurfaces(mode, surfaceStyle, accentId, rawAccentHex);
    const surfaceList = [surfaces.bg, surfaces.panel, surfaces.panel2, surfaces.panel3];
    const preferText = mode === 'light' ? 'dark' : 'light';
    surfaces.faint = ensureReadable(surfaces.faint, surfaceList, 5.0, preferText);
    surfaces.muted = ensureReadable(surfaces.muted, surfaceList, 5.1, preferText);
    surfaces.ink = ensureReadable(surfaces.ink, surfaceList, 8, preferText);
    const accentBg = [surfaces.bg, surfaces.panel, surfaces.panel2, surfaces.panel3];
    const accentText = ensureReadable(toHex(rgb), accentBg, 5.1, mode === 'light' ? 'dark' : 'light');
    const action = pickAction(rgb, surfaces, mode === 'light' ? 'dark' : 'light', mode === 'light' && accentId !== 'custom');
    const actionRgb = parseHex(action.bg);
    const accentStrong = ensureReadable(toHex(mix(parseHex(accentText), mode === 'light' ? [0, 0, 0] : [255, 255, 255], 0.12)), accentBg, 5.1, mode === 'light' ? 'dark' : 'light');
    const focus = ensureReadable(toHex(mix(parseHex(accentText), mode === 'light' ? [0, 0, 0] : [255, 255, 255], 0.08)), accentBg, 4.5, mode === 'light' ? 'dark' : 'light');
    const softAlpha = mode === 'light' ? 0.10 : mode === 'black' ? 0.17 : 0.14;
    const sem = Object.assign({}, SEMANTIC[mode] || SEMANTIC.dark);
    const panelRgb = parseHex(surfaces.panel);
    Object.keys(sem).forEach((key) => {
      const c = ensureReadable(sem[key], accentBg, 4.8, mode === 'light' ? 'dark' : 'light');
      sem[key] = c;
      const tinted = toHex(mix(panelRgb, parseHex(c), mode === 'light' ? 0.10 : 0.14));
      sem[key] = ensureReadable(c, [tinted].concat(accentBg), 4.8, mode === 'light' ? 'dark' : 'light');
    });
    const tokens = {
      '--pf-bg': surfaces.bg, '--pf-bg-2': surfaces.bg2, '--pf-panel': surfaces.panel, '--pf-panel-2': surfaces.panel2, '--pf-panel-3': surfaces.panel3,
      '--pf-line': surfaces.line, '--pf-line-2': surfaces.line2, '--pf-ink': surfaces.ink, '--pf-muted': surfaces.muted, '--pf-faint': surfaces.faint,
      '--pf-accent': accentText, '--pf-accent-strong': accentStrong, '--pf-accent-soft': rgba(actionRgb, softAlpha),
      '--pf-accent-soft-strong': rgba(actionRgb, Math.min(0.32, softAlpha + 0.10)),
      '--pf-action': action.bg, '--pf-action-ink': action.ink, '--pf-action-hover': toHex(mix(actionRgb, action.inkRgb === [9, 13, 12] || luminance(actionRgb) > 0.45 ? [0, 0, 0] : [255, 255, 255], 0.10)),
      '--pf-action-pressed': toHex(mix(actionRgb, [0, 0, 0], 0.18)),
      '--pf-focus': focus, '--pf-chart-area': rgba(parseHex(accentText), mode === 'light' ? 0.11 : 0.15),
      '--pf-panel-grad': mode === 'light' ? 'linear-gradient(180deg, rgba(255,255,255,.55), rgba(255,255,255,0) 45%)' : 'linear-gradient(180deg, rgba(255,255,255,.02), rgba(255,255,255,0) 42%)',
      '--pf-shadow': mode === 'light' ? '0 18px 42px rgba(16,33,28,.12)' : '0 22px 55px rgba(0,0,0,.42)',
      '--pf-scrim': mode === 'light' ? 'rgba(16,28,25,.42)' : mode === 'black' ? 'rgba(0,0,0,.78)' : 'rgba(4,8,7,.68)',
    };
    Object.keys(sem).forEach((key) => {
      const c = sem[key];
      tokens['--pf-' + key] = c;
      tokens['--pf-' + key + '-soft'] = rgba(parseHex(c), mode === 'light' ? 0.10 : 0.14);
    });
    return { tokens, surfaces, meta: { original: toHex(rgb), accentText, actionBg: action.bg, actionInk: action.ink, actionHover: tokens['--pf-action-hover'], actionPressed: tokens['--pf-action-pressed'], focus, soft: tokens['--pf-accent-soft'], accentStrong, mode, surfaceStyle } };
  };

  PF.applyPalette = function (app, palette, rawMode) {
    const tokens = palette.tokens;
    Object.keys(tokens).forEach((key) => app.style.setProperty(key, tokens[key]));
    app.dataset.surfaceStyle = palette.meta.surfaceStyle;
    app.dataset.appearanceMode = rawMode || palette.meta.mode;
  };

  PF.hexInfo = function (value) {
    const hex = normalizeHex(value);
    if (!hex) return null;
    return { hex, rgb: parseHex(hex) };
  };
  PF.validateHex = function (value) { return normalizeHex(value); };
  PF.contrastRgb = contrastRgb;
  PF.contrastHex = contrastHex;
  PF.parseHexColor = parseHex;
  PF.normalizeHex = normalizeHex;
  PF.rgbToHex = toHex;
  PF.ensureReadable = ensureReadable;
})();
