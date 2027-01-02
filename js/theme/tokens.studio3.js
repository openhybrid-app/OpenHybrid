// @ts-check
// =============================================================================
// STUDIO 3.0 — appearance, colour derivation and personalisation model
//
// Pure model + one DOM apply helper. The chosen accent colour is preserved
// separately from the derived semantic tokens. All preferences live under
// appState.settings.studio3 (device-local) and the legacy settings.theme /
// settings.palette values remain compatible mirrors.
// =============================================================================
import { normalizeBackgroundPrefs } from '../appearance/backgrounds.js';

export const STUDIO3_APPEARANCE_MODES = Object.freeze([
  { id: 'system', label: 'Follow system' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'black', label: 'AMOLED black' },
]);

export const STUDIO3_SURFACE_STYLES = Object.freeze([
  { id: 'neutral', label: 'Neutral' },
  { id: 'tinted', label: 'Subtle accent tint' },
]);

/** The 12 curated accents plus Custom. `teal` is the default. */
export const STUDIO3_ACCENTS = Object.freeze([
  { id: 'teal', name: 'OpenHybrid Teal', hex: '#3dd6b4' },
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
]);

export const STUDIO3_DENSITIES = Object.freeze([
  { id: 'comfortable', label: 'Comfortable' },
  { id: 'compact', label: 'Compact' },
]);

export const STUDIO3_ICONS = Object.freeze([
  { id: 'original', name: 'Original' },
  { id: 'studio', name: 'Studio' },
  { id: 'midnight', name: 'Midnight' },
  { id: 'arctic', name: 'Arctic' },
  { id: 'signature-teal', name: 'Signature Teal' },
  { id: 'performance-blue', name: 'Performance Blue' },
  { id: 'stealth', name: 'Stealth' },
  { id: 'christmas', name: 'Christmas' },
  { id: 'halloween', name: 'Halloween' },
  { id: 'newyear', name: 'New Year' },
  { id: 'easter', name: 'Easter' },
  { id: 'birthday', name: 'Birthday' },
]);

/** Seasonal theme id → optional seasonal launcher icon id. */
export const STUDIO3_SEASON_ICON = Object.freeze({
  christmas: 'christmas', halloween: 'halloween', newyear: 'newyear', easter: 'easter', birthday: 'birthday',
});

export const STUDIO3_SEASONS = Object.freeze([
  { id: 'christmas', name: 'Christmas', window: '1–31 December', windowText: '1–31 Dec', accent: '#a82f44', secondary: '#2f9e68', glow: '#f1cc70' },
  { id: 'halloween', name: 'Halloween', window: '24–31 October', windowText: '24–31 Oct', accent: '#d96a1c', secondary: '#9b6bdd', glow: '#f1bd55' },
  { id: 'newyear', name: 'New Year', window: '1–7 January', windowText: '1–7 Jan', accent: '#b38a2e', secondary: '#6ea8ff', glow: '#f1d58b' },
  { id: 'easter', name: 'Easter', window: 'Good Friday – Easter Monday', windowText: 'Good Friday – Easter Monday', accent: '#8a5cc7', secondary: '#62b48f', glow: '#f3d989' },
  { id: 'birthday', name: 'Birthday', window: 'Your stored birthday (optional)', windowText: 'Your birthday', accent: '#c64f91', secondary: '#65b7e8', glow: '#f5d07d', optional: true },
]);

export const STUDIO3_HOME_SECTIONS = Object.freeze([
  { id: 'week', label: 'Weekly training calendar', hint: 'Seven-day training plan strip' },
  { id: 'coaching', label: 'Coaching note', hint: 'One actionable recommendation' },
  { id: 'recovery', label: 'Recovery details', hint: 'HRV, resting heart rate, sleep and load' },
  { id: 'performance', label: 'Performance metrics', hint: 'Selected metrics with compact trends' },
  { id: 'recent', label: 'Recent activity & records', hint: 'Latest workouts and personal records' },
]);
export const STUDIO3_HOME_METRICS = Object.freeze([
  { id: 'volume', label: 'Strength volume' },
  { id: 'duration', label: 'Training time' },
  { id: 'sessions', label: 'Recorded sessions' },
  { id: 'conditioning', label: 'Conditioning' },
]);
const HOME_METRIC_ALIASES = Object.freeze({ running: 'conditioning', load: 'duration', readiness: 'duration', bodyweight: 'sessions' });

/** @returns {any} */
export function defaultStudio3Prefs() {
  return {
    version: 1,
    appearance: { mode: 'system', accent: 'teal', customHex: '', surfaceStyle: 'neutral', density: 'comfortable', recent: [] },
    home: { readinessMode: 'auto', metrics: ['volume', 'duration', 'sessions', 'conditioning'] },
    season: { mode: 'off', theme: 'christmas', accentOverride: true, intensity: 'subtle', animations: true, showDuringWorkouts: false, birthdayEnabled: false, iconAuto: false },
    backgrounds: normalizeBackgroundPrefs(null),
    appIcon: 'original',
  };
}

export function accentDefinition(id) {
  return STUDIO3_ACCENTS.find((a) => a.id === id) || STUDIO3_ACCENTS[0];
}
export function accentByIdOrCustom(id, customHex) {
  if (id === 'custom') {
    const hex = normalizeHexColor(customHex);
    return { id: 'custom', name: 'Custom', hex: hex || STUDIO3_ACCENTS[0].hex, custom: true };
  }
  const found = accentDefinition(id);
  return { ...found, custom: false };
}

export function parseHexColor(value) {
  let hex = String(value == null ? '' : value).trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(hex)) hex = hex.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
}
export function normalizeHexColor(value) {
  const rgb = parseHexColor(value);
  if (!rgb) return null;
  return '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const toHex = (rgb) => '#' + rgb.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * clamp(t, 0, 1));
const rgba = (rgb, alpha) => `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${alpha})`;
function lum(rgb) {
  const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}
export function contrastRgb(a, b) {
  const la = lum(a), lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
export function contrastHex(a, b) {
  const ra = parseHexColor(a), rb = parseHexColor(b);
  return ra && rb ? contrastRgb(ra, rb) : 0;
}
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
/** Adjust a colour's lightness (preserving hue) until it clears `ratio` on all backgrounds. */
export function ensureReadable(hex, backgrounds, ratio, prefer) {
  const fg = parseHexColor(hex) || [128, 128, 128];
  const bgs = backgrounds.map((b) => parseHexColor(b) || [0, 0, 0]);
  const score = (rgb) => Math.min(...bgs.map((b) => contrastRgb(rgb, b)));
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
      let dist = Math.abs(l - hsl.l);
      if (prefer === 'light' && l < hsl.l) dist += 0.2;
      if (prefer === 'dark' && l > hsl.l) dist += 0.2;
      if (!best || dist < best.dist) best = { rgb: c, dist };
    }
  }
  if (best) return toHex(best.rgb);
  return score([0, 0, 0]) >= score([255, 255, 255]) ? '#000000' : '#ffffff';
}

const BASE_SURFACES = {
  teal: {
    dark: { bg: '#0e1211', bg2: '#121816', panel: '#151c1a', panel2: '#1b2421', panel3: '#24312c', line: '#293a34', line2: '#3a5048', ink: '#f1f6f3', muted: '#9db0a8', faint: '#7c9088' },
    light: { bg: '#f2f7f5', bg2: '#eaf2ef', panel: '#ffffff', panel2: '#edf4f1', panel3: '#dfeae5', line: '#d0e0da', line2: '#b5cbc3', ink: '#10211c', muted: '#4f6861', faint: '#576d65' },
    black: { bg: '#000000', bg2: '#040706', panel: '#080d0b', panel2: '#0f1613', panel3: '#16211d', line: '#1b2a24', line2: '#293d35', ink: '#f2faf7', muted: '#9bb3aa', faint: '#7a948a' },
  },
  blue: {
    dark: { bg: '#080e17', bg2: '#0b1320', panel: '#101a27', panel2: '#162334', panel3: '#1d2f44', line: '#263b53', line2: '#365273', ink: '#eff6ff', muted: '#98aec8', faint: '#738ca8' },
    light: { bg: '#eef3f9', bg2: '#e6eef8', panel: '#ffffff', panel2: '#ebf2fa', panel3: '#dde8f4', line: '#c9d9ea', line2: '#aec4dc', ink: '#0d1a2a', muted: '#4e6279', faint: '#586e83' },
    black: { bg: '#000000', bg2: '#03060c', panel: '#070c15', panel2: '#0c1523', panel3: '#122035', line: '#1a2c46', line2: '#284062', ink: '#eff7ff', muted: '#96afcc', faint: '#738fae' },
  },
  generic: {
    dark: { bg: '#0e1112', bg2: '#121718', panel: '#161c1d', panel2: '#1d2526', panel3: '#273132', line: '#2c393a', line2: '#3b4d4e', ink: '#f1f6f5', muted: '#9fb2b0', faint: '#7e9290' },
    light: { bg: '#f2f6f5', bg2: '#eaf1ef', panel: '#ffffff', panel2: '#edf4f2', panel3: '#dfeae7', line: '#d0dfda', line2: '#b4cbc4', ink: '#10211e', muted: '#4f6862', faint: '#586f69' },
    black: { bg: '#000000', bg2: '#050707', panel: '#090c0c', panel2: '#101515', panel3: '#181f1f', line: '#1e2929', line2: '#2b3a3a', ink: '#f3f8f8', muted: '#9eb2b1', faint: '#7c9391' },
  },
};

function surfaceFamily(accentId) {
  if (accentId === 'teal') return 'teal';
  if (accentId === 'blue') return 'blue';
  return 'generic';
}
export function studio3BaseSurfaces(mode, surfaceStyle, accentId, hex) {
  const family = surfaceFamily(accentId);
  const base = { ...(BASE_SURFACES[family][mode] || BASE_SURFACES.generic.dark) };
  if (surfaceStyle !== 'tinted') return base;
  const accent = parseHexColor(hex) || [128, 128, 128];
  const pct = mode === 'light'
    ? { bg: 0.03, bg2: 0.04, panel: 0.016, panel2: 0.045, panel3: 0.07, line: 0.10, line2: 0.16 }
    : { bg: 0.03, bg2: 0.038, panel: 0.045, panel2: 0.06, panel3: 0.08, line: 0.14, line2: 0.20 };
  const out = { ...base };
  for (const key of /** @type {const} */ (['bg', 'bg2', 'panel', 'panel2', 'panel3', 'line', 'line2'])) {
    out[key] = toHex(mix(parseHexColor(base[key]), accent, pct[key]));
  }
  return out;
}

const SEMANTIC = {
  dark: { strength: '#b197fc', running: '#4cc9f0', conditioning: '#ffb454', recovery: '#65e6a5', mobility: '#f2a6c8', done: '#65e6a5', warning: '#ffc56b', record: '#f6c453', danger: '#ff8585', info: '#8fbcff' },
  light: { strength: '#6741c7', running: '#0b6e9e', conditioning: '#8a5600', recovery: '#0a7a54', mobility: '#a53268', done: '#0a7a54', warning: '#7f5200', record: '#7a4e00', danger: '#b3261e', info: '#1d4ed8' },
  black: { strength: '#b79fff', running: '#5fd1f5', conditioning: '#ffbe66', recovery: '#6ceba9', mobility: '#f6b1ce', done: '#6ceba9', warning: '#ffce7d', record: '#f9cc61', danger: '#ff9292', info: '#9ac5ff' },
};

function pickAction(baseRgb, surfaces, prefer, preferWhiteInk) {
  const bgs = [surfaces.bg, surfaces.bg2, surfaces.panel, surfaces.panel2].map((h) => parseHexColor(h) || [0, 0, 0]);
  const white = [255, 255, 255], dark = [9, 13, 12];
  const hsl = rgbToHsl(baseRgb);
  if (preferWhiteInk) {
    for (let i = Math.round(hsl.l * 100); i >= 0; i -= 1) {
      const l = i / 100;
      const rgb = hslToRgb(hsl.h, hsl.s, l);
      const minBg = Math.min(...bgs.map((b) => contrastRgb(rgb, b)));
      if (minBg >= 3.05 && contrastRgb(rgb, white) >= 4.65) return { bg: toHex(rgb), ink: '#ffffff', inkRgb: white };
    }
  }
  /** @type {any} */ let best = null;
  const consider = (rgb, l) => {
    if (Math.min(...bgs.map((b) => contrastRgb(rgb, b))) < 3.05) return;
    const wc = contrastRgb(rgb, white), dc = contrastRgb(rgb, dark);
    const ink = wc >= dc ? white : dark;
    if (Math.max(wc, dc) < 4.65) return;
    let dist = Math.abs(l - hsl.l);
    if (prefer === 'light' && l > hsl.l) dist += 0.22;
    if (prefer === 'dark' && l < hsl.l) dist += 0.22;
    if (!best || dist < best.dist) best = { rgb, ink, dist };
  };
  /** @type {any} */ let saturatedBest = null;
  for (let i = 0; i <= 100; i += 1) {
    const before = best;
    consider(hslToRgb(hsl.h, hsl.s, i / 100), i / 100);
    if (best && best !== before) saturatedBest = best;
  }
  if (saturatedBest) return { bg: toHex(saturatedBest.rgb), ink: toHex(saturatedBest.ink), inkRgb: saturatedBest.ink };
  for (let i = 0; i <= 100; i += 1) consider(hslToRgb(hsl.h, Math.min(hsl.s, 0.18), i / 100), i / 100);
  if (best) return { bg: toHex(best.rgb), ink: toHex(best.ink), inkRgb: best.ink };
  const isLightBg = lum(bgs[0]) > 0.4;
  return isLightBg ? { bg: '#111514', ink: '#ffffff', inkRgb: white } : { bg: '#f4f7f6', ink: '#0c1110', inkRgb: dark };
}

/**
 * Derive semantic tokens for any valid RGB accent, resolved mode and surface style.
 * The original accent stays available in `meta.original`; rendered text/actions
 * consume the derived tokens.
 * @param {string} rawAccentHex
 * @param {'light'|'dark'|'black'} mode
 * @param {{accentId?:string, surfaceStyle?:'neutral'|'tinted'}} [opts]
 */
/**
 * Theme-aware scrim shown above a personal background so text and panels stay
 * readable for any image. Light uses a pale veil; dark/AMOLED use near-black.
 * @param {'light'|'dark'|'black'} mode @param {number} dim 0..85
 */
export function studio3BackgroundScrim(mode, dim) {
  const d = Math.max(0, Math.min(85, Number(dim) || 0));
  const alpha = (0.38 + (d / 100) * 0.42).toFixed(2);
  return mode === 'light' ? `rgba(242, 247, 245, ${alpha})` : `rgba(8, 12, 11, ${alpha})`;
}

export function deriveStudio3Palette(rawAccentHex, mode, opts = {}) {
  const accentId = opts.accentId || 'custom';
  const surfaceStyle = opts.surfaceStyle === 'tinted' ? 'tinted' : 'neutral';
  const rgb = parseHexColor(rawAccentHex) || parseHexColor(STUDIO3_ACCENTS[0].hex);
  const surfaces = studio3BaseSurfaces(mode, surfaceStyle, accentId, rawAccentHex);
  const surfaceList = [surfaces.bg, surfaces.panel, surfaces.panel2, surfaces.panel3];
  const preferText = mode === 'light' ? 'dark' : 'light';
  surfaces.faint = ensureReadable(surfaces.faint, surfaceList, 5.0, preferText);
  surfaces.muted = ensureReadable(surfaces.muted, surfaceList, 5.1, preferText);
  surfaces.ink = ensureReadable(surfaces.ink, surfaceList, 8.0, preferText);
  const accentText = ensureReadable(toHex(rgb), surfaceList, 5.1, preferText);
  const action = pickAction(rgb, surfaces, mode === 'light' ? 'dark' : 'light', mode === 'light' && accentId !== 'custom');
  const actionRgb = parseHexColor(action.bg) || [9, 13, 12];
  const accentStrong = ensureReadable(toHex(mix(parseHexColor(accentText), mode === 'light' ? [0, 0, 0] : [255, 255, 255], 0.12)), surfaceList, 5.1, preferText);
  const focus = ensureReadable(toHex(mix(parseHexColor(accentText), mode === 'light' ? [0, 0, 0] : [255, 255, 255], 0.08)), surfaceList, 4.5, preferText);
  const softAlpha = mode === 'light' ? 0.10 : mode === 'black' ? 0.17 : 0.14;
  const panelRgb = parseHexColor(surfaces.panel) || [16, 17, 16];
  const sem = /** @type {Record<string,string>} */ ({ ...(SEMANTIC[mode] || SEMANTIC.dark) });
  for (const key of Object.keys(sem)) {
    let c = ensureReadable(sem[key], surfaceList, 4.8, preferText);
    const tinted = toHex(mix(panelRgb, parseHexColor(c) || [128, 128, 128], mode === 'light' ? 0.10 : 0.14));
    c = ensureReadable(c, [tinted, ...surfaceList], 4.8, preferText);
    sem[key] = c;
  }
  const actionHover = toHex(mix(actionRgb, action.ink === '#ffffff' ? [255, 255, 255] : [0, 0, 0], 0.10));
  const actionPressed = toHex(mix(actionRgb, [0, 0, 0], 0.18));
  const tokens = {
    '--bg': surfaces.bg, '--bg-2': surfaces.bg2, '--surface-1': surfaces.panel, '--surface-2': surfaces.panel2, '--surface-3': surfaces.panel3,
    '--divider': surfaces.line, '--border-strong': surfaces.line2,
    '--text': surfaces.ink, '--text-2': surfaces.muted, '--text-3': surfaces.faint, '--text-inverse': action.ink,
    '--accent': accentText, '--accent-pressed': accentStrong, '--accent-strong': accentStrong,
    '--accent-subtle': rgba(actionRgb, softAlpha), '--on-accent': action.ink, '--accent-text': accentText,
    '--action-fill': action.bg, '--action-ink': action.ink, '--action-hover': actionHover, '--action-pressed': actionPressed,
    '--focus-ring': focus, '--overlay-scrim': mode === 'light' ? 'rgba(16,28,25,.42)' : mode === 'black' ? 'rgba(0,0,0,.78)' : 'rgba(4,8,7,.68)',
    '--success': sem.done, '--success-text': sem.done, '--success-subtle': rgba(parseHexColor(sem.done) || [0, 0, 0], mode === 'light' ? 0.10 : 0.14),
    '--warning': sem.warning, '--warning-text': sem.warning, '--warning-subtle': rgba(parseHexColor(sem.warning) || [0, 0, 0], mode === 'light' ? 0.10 : 0.14),
    '--danger': sem.danger, '--danger-text': sem.danger, '--danger-subtle': rgba(parseHexColor(sem.danger) || [0, 0, 0], mode === 'light' ? 0.10 : 0.14),
    '--info': sem.info, '--info-text': sem.info, '--info-subtle': rgba(parseHexColor(sem.info) || [0, 0, 0], mode === 'light' ? 0.10 : 0.14),
    '--domain-strength': sem.strength, '--domain-endurance': sem.running, '--domain-recovery': sem.recovery,
    '--s3-strength': sem.strength, '--s3-running': sem.running, '--s3-conditioning': sem.conditioning, '--s3-recovery': sem.recovery, '--s3-mobility': sem.mobility,
    '--s3-done': sem.done, '--s3-warning': sem.warning, '--s3-record': sem.record, '--s3-danger': sem.danger,
    '--s3-accent-soft': rgba(actionRgb, softAlpha), '--s3-accent-soft-strong': rgba(actionRgb, Math.min(0.32, softAlpha + 0.1)),
    '--s3-panel-grad': mode === 'light' ? 'linear-gradient(180deg, rgba(255,255,255,.55), rgba(255,255,255,0) 45%)' : 'linear-gradient(180deg, rgba(255,255,255,.02), rgba(255,255,255,0) 42%)',
    '--s3-shadow': mode === 'light' ? '0 18px 42px rgba(16,33,28,.12)' : '0 22px 55px rgba(0,0,0,.42)',
    '--s3-shape': '14px',
  };
  // RGB triplet for legacy rgba(var(--accent-rgb), a) users.
  const accentRgb = parseHexColor(accentText) || rgb;
  tokens['--accent-rgb'] = `${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}`;
  return { tokens, surfaces, sem, meta: { original: toHex(rgb), accentText, actionBg: action.bg, actionInk: action.ink, actionHover, actionPressed, focus, accentStrong, mode, surfaceStyle, accentId } };
}

export function resolveStudio3Mode(mode, prefersDark = false) {
  if (mode === 'light' || mode === 'dark' || mode === 'black') return mode;
  return prefersDark ? 'dark' : 'light';
}

/** @param {any} raw */
export function normalizeStudio3Prefs(raw) {
  const base = defaultStudio3Prefs();
  if (!raw || typeof raw !== 'object') return base;
  const ap = raw.appearance && typeof raw.appearance === 'object' ? raw.appearance : {};
  const mode = STUDIO3_APPEARANCE_MODES.some((m) => m.id === ap.mode) ? ap.mode : base.appearance.mode;
  const accent = ap.accent === 'custom' || STUDIO3_ACCENTS.some((a) => a.id === ap.accent) ? ap.accent : 'teal';
  const customHex = normalizeHexColor(ap.customHex) || '';
  const recent = (Array.isArray(ap.recent) ? ap.recent : []).map((h) => normalizeHexColor(h)).filter((h, i, a) => h && a.indexOf(h) === i).slice(0, 8);
  const surfaceStyle = STUDIO3_SURFACE_STYLES.some((s) => s.id === ap.surfaceStyle) ? ap.surfaceStyle : 'neutral';
  const density = STUDIO3_DENSITIES.some((d) => d.id === ap.density) ? ap.density : 'comfortable';
  const homeRaw = raw.home && typeof raw.home === 'object' ? raw.home : {};
  const readinessMode = ['auto', 'compact', 'expanded'].includes(homeRaw.readinessMode) ? homeRaw.readinessMode : 'auto';
  const metrics = (Array.isArray(homeRaw.metrics) ? homeRaw.metrics : base.home.metrics).map((id) => HOME_METRIC_ALIASES[id] || id).filter((id, i, a) => STUDIO3_HOME_METRICS.some((m) => m.id === id) && a.indexOf(id) === i).slice(0, 4);
  const seasonRaw = raw.season && typeof raw.season === 'object' ? raw.season : {};
  const theme = STUDIO3_SEASONS.some((s) => s.id === seasonRaw.theme) ? seasonRaw.theme : 'christmas';
  const appIcon = STUDIO3_ICONS.some((i) => i.id === raw.appIcon) ? raw.appIcon : 'original';
  const backgrounds = normalizeBackgroundPrefs(raw.backgrounds);
  return {
    version: 1,
    appearance: { mode, accent, customHex, surfaceStyle, density, recent },
    home: { readinessMode, metrics: metrics.length ? metrics : base.home.metrics.slice() },
    season: {
      mode: ['off', 'auto', 'on'].includes(seasonRaw.mode) ? seasonRaw.mode : 'off', theme,
      accentOverride: seasonRaw.accentOverride !== false, intensity: seasonRaw.intensity === 'festive' ? 'festive' : 'subtle',
      animations: seasonRaw.animations !== false, showDuringWorkouts: seasonRaw.showDuringWorkouts === true, birthdayEnabled: seasonRaw.birthdayEnabled === true,
      iconAuto: seasonRaw.iconAuto === true,
    },
    backgrounds,
    appIcon,
  };
}

/** Legacy compatibility: synthesize Studio 3 preferences from existing theme/palette when absent. */
export function studio3PrefsFromState(state) {
  const raw = state?.settings?.studio3;
  if (raw && typeof raw === 'object') return normalizeStudio3Prefs(raw);
  const prefs = defaultStudio3Prefs();
  const legacyTheme = state?.settings?.theme;
  prefs.appearance.mode = ['light', 'dark', 'system'].includes(legacyTheme) ? legacyTheme : 'system';
  const legacyPalette = state?.settings?.palette;
  if (legacyPalette === 'slate') prefs.appearance.accent = 'blue';
  else if (legacyPalette === 'forest') prefs.appearance.accent = 'forest';
  else if (legacyPalette === 'ember') prefs.appearance.accent = 'sunset';
  else prefs.appearance.accent = 'teal';
  return prefs;
}

/** Mirror Studio 3 appearance into the legacy theme/palette fields for older screens and backups. */
export function legacySettingsMirror(prefs) {
  const ap = normalizeStudio3Prefs(prefs).appearance;
  const legacyTheme = ap.mode === 'light' ? 'light' : ap.mode === 'system' ? 'system' : 'dark';
  const legacyPalette = ap.accent === 'blue' ? 'slate' : ap.accent === 'forest' ? 'forest' : ap.accent === 'sunset' || ap.accent === 'amber' || ap.accent === 'crimson' ? 'ember' : 'midnight';
  return { theme: legacyTheme, palette: legacyPalette };
}

// ── Seasonal calendar windows ────────────────────────────────────────────────
function pad2(n) { return String(n).padStart(2, '0'); }
function localDate(value) {
  if (value instanceof Date) return value;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T12:00:00`);
  return value ? new Date(value) : new Date();
}
export function easterSunday(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}
export function isSeasonWindow(seasonId, dateValue) {
  const date = localDate(dateValue);
  const year = date.getFullYear();
  const md = `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  if (seasonId === 'christmas') return md >= '12-01' && md <= '12-31';
  if (seasonId === 'newyear') return md >= '01-01' && md <= '01-07';
  if (seasonId === 'halloween') return md >= '10-24' && md <= '10-31';
  if (seasonId === 'easter') {
    const easter = easterSunday(year);
    const start = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() - 2);
    const end = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() + 1);
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    return day >= start && day <= end;
  }
  return false;
}
/** Stored birthday matching uses local month/day only; never creates/stores a DOB. */
export function isBirthdayDate(dateValue, birthDate) {
  if (!birthDate || typeof birthDate !== 'string') return false;
  const dob = localDate(birthDate);
  if (Number.isNaN(dob.getTime())) return false;
  const date = localDate(dateValue);
  return dob.getMonth() === date.getMonth() && dob.getDate() === date.getDate();
}
/** @param {any} prefs @param {any} state @param {Date|string} [dateValue] */
export function activeSeasonForDate(prefs, state, dateValue = new Date()) {
  const season = prefs?.season || {};
  if (season.mode === 'off') return null;
  if (season.mode === 'on') return STUDIO3_SEASONS.some((s) => s.id === season.theme) ? season.theme : null;
  if (season.mode === 'auto') {
    const theme = season.theme;
    if (theme && theme !== 'birthday' && isSeasonWindow(theme, dateValue)) return theme;
    if (season.birthdayEnabled && isBirthdayDate(dateValue, state?.settings?.birthDate)) return 'birthday';
  }
  return null;
}
export function seasonDefinition(id) {
  return STUDIO3_SEASONS.find((s) => s.id === id) || null;
}

/**
 * Optional seasonal launcher icon for a date. Off unless the athlete explicitly
 * enables season.iconAuto. Calendar windows match the seasonal themes; the
 * birthday icon requires the stored-birthday opt-in.
 * @param {any} prefs @param {any} state @param {Date|string} [dateValue]
 * @returns {string|null}
 */
export function seasonalAppIconForDate(prefs, state, dateValue = new Date()) {
  const normalized = normalizeStudio3Prefs(prefs);
  if (normalized.season.iconAuto !== true) return null;
  for (const id of ['christmas', 'halloween', 'newyear', 'easter']) {
    if (isSeasonWindow(id, dateValue)) return STUDIO3_SEASON_ICON[id] || null;
  }
  if (normalized.season.birthdayEnabled && isBirthdayDate(dateValue, state?.settings?.birthDate)) {
    return STUDIO3_SEASON_ICON.birthday || null;
  }
  return null;
}

/** Resolve the launcher icon preference that should be active for a date. */
export function effectiveSeasonalAppIcon(prefs, state, dateValue = new Date()) {
  return seasonalAppIconForDate(prefs, state, dateValue) || normalizeStudio3Prefs(prefs).appIcon;
}

/**
 * Apply base/seasonal palette tokens and metadata to the document element.
 * The runtime calls this after prefs changes and on system theme changes.
 * @param {HTMLElement} root
 * @param {any} prefs
 * @param {{ resolvedMode?: 'light'|'dark'; rawMode?: string; seasonId?: string|null; seasonOverlay?: boolean }} [opts]
 */
export function applyStudio3Tokens(root, prefs, opts = {}) {
  if (!root?.style?.setProperty) return null;
  const normalized = normalizeStudio3Prefs(prefs);
  const ap = normalized.appearance;
  const resolvedMode = opts.resolvedMode || resolveStudio3Mode(ap.mode, false);
  const accent = accentByIdOrCustom(ap.accent, ap.customHex);
  let palette = deriveStudio3Palette(accent.hex, resolvedMode, { accentId: accent.id, surfaceStyle: ap.surfaceStyle });
  const seasonId = opts.seasonId || null;
  const season = seasonId ? seasonDefinition(seasonId) : null;
  if (season && ap && normalized.season.accentOverride && opts.seasonOverlay !== false) {
    palette = deriveStudio3Palette(season.accent, resolvedMode, { accentId: 'season', surfaceStyle: ap.surfaceStyle });
  }
  for (const [key, value] of Object.entries(palette.tokens)) root.style.setProperty(key, /** @type {string} */ (value));
  root.dataset.studio3 = 'on';
  root.dataset.theme = resolvedMode === 'light' ? 'light' : 'dark';
  root.dataset.appearanceMode = ap.mode;
  root.dataset.surfaceStyle = ap.surfaceStyle;
  root.dataset.density = ap.density;
  root.dataset.s3BgScope = normalized.backgrounds.scope;
  root.dataset.season = seasonId || '';
  if (season) {
    root.style.setProperty('--s3-season-secondary', season.secondary);
    root.style.setProperty('--s3-season-glow', season.glow);
  } else {
    root.style.removeProperty('--s3-season-secondary');
    root.style.removeProperty('--s3-season-glow');
  }
  root.style.colorScheme = resolvedMode === 'light' ? 'light' : 'dark';
  root.style.setProperty('--s3-bg-scrim', studio3BackgroundScrim(resolvedMode, normalized.backgrounds.dim));
  const meta = typeof document !== 'undefined' ? document.querySelector('meta[name="theme-color"]') : null;
  if (meta) meta.setAttribute('content', palette.surfaces.bg);
  return palette;
}
