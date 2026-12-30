// @ts-check
// =============================================================================
// THEME TOKENS (js/theme/tokens.js)
//
// The semantic layer components consume. CSS owns the same names as custom
// properties; this module is the resolved read path for canvas/SVG charts and
// for the future theme engine. `useThemeTokens` subscribes to `theme:changed`
// so a chart can redraw when the active theme changes.
// =============================================================================

/** @typedef {Record<string, string>} TokenMap */

/**
 * Canvas fallbacks for the body-map heat ramp (the CSS tokens in tokens.css are
 * the source of truth; `--heat-0` is a var() reference and cannot be painted).
 * Kept in the token layer so a component does not own raw colours.
 */
export const BODY_HEAT_FALLBACK = Object.freeze([
  'rgba(255,255,255,0.10)',
  'rgba(255,122,26,0.28)',
  'rgba(255,122,26,0.50)',
  'rgba(255,122,26,0.74)',
  'rgba(255,122,26,0.96)',
]);

/** The silhouette outline on the dark workout card. */
export const BODY_MAP_STROKE = 'rgba(11, 18, 32, 0.9)';

/**
 * Light-mode body-map ramp for canvas. Mirrors the `html[data-theme="light"]`
 * heat tokens in css/tokens.css; the dark ramp above is too pale on paper.
 */
export const BODY_HEAT_FALLBACK_LIGHT = Object.freeze([
  '#B4C2D0', '#FDBA74', '#FB923C', '#F97316', '#C2410C',
]);

/** @type {TokenMap} */
export const MIDNIGHT_TOKENS = Object.freeze({
  bg: '#151614', 'surface-1': '#20231F', 'surface-2': '#282C26', 'surface-3': '#323730',
  divider: 'rgba(255,255,255,.08)', 'border-strong': 'rgba(255,255,255,.14)',
  text: '#F3F2ED', 'text-2': '#ACB0A8', 'text-3': '#A0A79D', 'text-inverse': '#10291F',
  accent: '#9FE4CF', 'accent-pressed': '#77C8AE', 'accent-subtle': 'rgba(159,228,207,.12)',
  'on-accent': '#10291F', 'accent-text': '#9FE4CF',
  'action-fill': '#0C7E6D', 'action-ink': '#FFFFFF',
  success: '#34D399', 'success-subtle': 'rgba(52,211,153,.14)',
  warning: '#FBBF24', 'warning-subtle': 'rgba(251,191,36,.14)',
  danger: '#F87171', 'danger-subtle': 'rgba(248,113,113,.14)',
  info: '#60A5FA', 'info-subtle': 'rgba(96,165,250,.14)',
  'warning-text': '#FBBF24', 'success-text': '#34D399', 'danger-text': '#FB8B8B', 'info-text': '#60A5FA',
  'domain-strength': '#7C8CFF', 'domain-endurance': '#FF9F5A', 'domain-recovery': '#34D399',
  'data-1': '#4C8DF6', 'data-2': '#34C77B', 'data-3': '#F59A3D', 'data-4': '#EF5A6F',
  'data-5': '#9B7BF2', 'data-6': '#E873B9', 'data-7': '#2BB8B0', 'data-8': '#8A8A8A',
  'overlay-scrim': 'rgba(21,22,20,.76)', 'focus-ring': '#9FE4CF',
});

/** @type {TokenMap} */
export const LIGHT_TOKENS = Object.freeze({
  bg: '#F8F7F3', 'surface-1': '#FFFFFF', 'surface-2': '#EEEFE8', 'surface-3': '#E6E8DF',
  divider: 'rgba(34,37,35,.12)', 'border-strong': 'rgba(34,37,35,.18)',
  text: '#222523', 'text-2': '#5F655E', 'text-3': '#535B53', 'text-inverse': '#FFFFFF',
  accent: '#087465', 'accent-pressed': '#065D51', 'accent-subtle': 'rgba(8,116,101,.12)',
  'on-accent': '#FFFFFF', 'accent-text': '#065D51',
  'action-fill': '#087465', 'action-ink': '#FFFFFF',
  success: '#047857', 'success-subtle': 'rgba(4,120,87,.10)',
  warning: '#B45309', 'warning-subtle': 'rgba(180,83,9,.10)',
  danger: '#B91C1C', 'danger-subtle': 'rgba(185,28,28,.10)',
  info: '#1D4ED8', 'info-subtle': 'rgba(29,78,216,.10)',
  'warning-text': '#92400E', 'success-text': '#065F46', 'danger-text': '#991B1B', 'info-text': '#1E40AF',
  'domain-strength': '#4338CA', 'domain-endurance': '#C2410C', 'domain-recovery': '#047857',
  'data-1': '#1D4ED8', 'data-2': '#047857', 'data-3': '#B45309', 'data-4': '#B91C1C',
  'data-5': '#6D28D9', 'data-6': '#BE185D', 'data-7': '#0F766E', 'data-8': '#475569',
  'overlay-scrim': 'rgba(34,37,35,.38)', 'focus-ring': '#087465',
});

/** @param {TokenMap} base @param {TokenMap} overrides */
function palette(base, overrides) {
  return Object.freeze({ ...base, ...overrides });
}

// Alternate dark palettes. Status/data colours are shared; only the surfaces,
// text and accent change. Mirrors the CSS blocks in css/tokens.css.
/** @type {TokenMap} */
export const SLATE_TOKENS = palette(MIDNIGHT_TOKENS, {
  bg: '#0A0F1A', 'surface-1': '#162033', 'surface-2': '#1C2941', 'surface-3': '#21314D',
  text: '#F1F5F9', 'text-2': '#B7C3D5', 'text-3': '#8D9BB1',
  'text-inverse': '#04202A', 'on-accent': '#04202A',
  'action-fill': '#38BDF8', 'action-ink': '#04202A',
  accent: '#38BDF8', 'accent-pressed': '#0EA5E9', 'accent-subtle': 'rgba(56,189,248,.14)',
  'accent-text': '#7DD3FC', 'overlay-scrim': 'rgba(10,15,26,.78)', 'focus-ring': '#38BDF8',
});

/** @type {TokenMap} */
export const FOREST_TOKENS = palette(MIDNIGHT_TOKENS, {
  bg: '#05100B', 'surface-1': '#0F2319', 'surface-2': '#132D20', 'surface-3': '#173626',
  text: '#EDF7F1', 'text-2': '#B0C7BA', 'text-3': '#88A895', 'text-inverse': '#04231A',
  accent: '#34D399', 'accent-pressed': '#10B981', 'accent-subtle': 'rgba(52,211,153,.14)',
  'on-accent': '#04231A', 'accent-text': '#6EE7B7',
  'action-fill': '#34D399', 'action-ink': '#04231A',
  'overlay-scrim': 'rgba(5,16,11,.78)', 'focus-ring': '#34D399',
});

/** @type {TokenMap} */
export const EMBER_TOKENS = palette(MIDNIGHT_TOKENS, {
  bg: '#120B08', 'surface-1': '#291B15', 'surface-2': '#34231B', 'surface-3': '#3E2A20',
  text: '#F7F0EA', 'text-2': '#CDB9AB', 'text-3': '#AB9282', 'text-inverse': '#2A1204',
  accent: '#FB923C', 'accent-pressed': '#F97316', 'accent-subtle': 'rgba(251,146,60,.14)',
  'on-accent': '#2A1204', 'accent-text': '#FDBA74',
  'action-fill': '#FB923C', 'action-ink': '#2A1204',
  'overlay-scrim': 'rgba(18,11,8,.78)', 'focus-ring': '#FB923C',
});

/** Dark palettes by id. Midnight is the fallback for an unknown value. */
export const PALETTE_TOKENS = Object.freeze({
  midnight: MIDNIGHT_TOKENS,
  slate: SLATE_TOKENS,
  forest: FOREST_TOKENS,
  ember: EMBER_TOKENS,
});

export const TOKEN_KEYS = Object.freeze(Object.keys(MIDNIGHT_TOKENS));
/**
 * Contextual dashboard artwork palette primitives (R4). Kept in the token
 * layer so SVG generation in js/dashboard/view.js contains no raw colours.
 */
export const DASHBOARD_ART_TOKENS = Object.freeze({
  rim: Object.freeze([[null, '#ecffed'], ['.14', '#6ce3c3'], ['.32', '#255449'], ['.59', '#0e2825'], ['1', '#030b10']]),
  metal: Object.freeze([[null, '#3b6966'], ['.16', '#edfefa'], ['.26', '#8fadaa'], ['.4', '#27433e'], ['.68', '#081a1e'], ['.8', '#59867d'], ['1', '#0a1519']]),
  face: Object.freeze([[null, '#54877f'], ['.34', '#203934'], ['.72', '#091d1e'], ['1', '#34786c']]),
  line: '#061718',
  discStroke: '#0d2823',
  ringOuter: '#081413',
  ringMid: '#63988c',
  innerStroke: '#071717',
  innerFill: '#091a1a',
  brandStroke: '#a4daca',
  barrelBand: '#26393b',
  barrelEndFill: '#071815',
  barrelEndStroke: '#6c9289',
});


/** @param {HTMLElement|null|undefined} root */
export function activeMode(root) {
  return root?.getAttribute?.('data-theme') === 'light' ? 'light' : 'dark';
}

/** @param {HTMLElement|null|undefined} root */
export function activePalette(root) {
  const id = root?.getAttribute?.('data-palette');
  return id && PALETTE_TOKENS[id] ? id : 'midnight';
}

/** @param {HTMLElement|null|undefined} root */
export function resolveThemeTokens(root) {
  if (activeMode(root) === 'light') return LIGHT_TOKENS;
  return PALETTE_TOKENS[activePalette(root)];
}

/** @param {string} key */
function customPropertyName(key) {
  return key.startsWith('--') ? key : `--${key}`;
}

/**
 * The browser/Android chrome colour cannot read a CSS variable, so it is the
 * one place that needs the resolved value pushed at runtime. Keeps the status
 * bar in step with light mode instead of pinning the boot navy.
 * @param {TokenMap} [tokens]
 * @param {Document|null} [doc]
 */
export function syncThemeColorMeta(tokens, doc = typeof document !== 'undefined' ? document : null) {
  const meta = doc?.querySelector?.('meta[name="theme-color"]');
  if (!meta) return;
  meta.setAttribute('content', (tokens || MIDNIGHT_TOKENS).bg);
}

/**
 * Publish the semantic layer as CSS custom properties. CSS already defines the
 * default values; this is the runtime path for the theme engine and for tests.
 * @param {HTMLElement|null|undefined} root
 * @param {TokenMap} [tokens]
 */
export function applyThemeTokens(root, tokens) {
  if (!root?.style?.setProperty) return;
  const map = tokens || resolveThemeTokens(root);
  for (const [key, value] of Object.entries(map)) {
    root.style.setProperty(customPropertyName(key), value);
  }
  syncThemeColorMeta(map);
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent('theme:changed', { detail: { mode: activeMode(root), palette: activePalette(root), tokens: map } }));
  }
}

/**
 * Share Studio colour presets. Canvas cannot consume CSS custom properties, so
 * the approved card palettes live here in the token layer with the rest of the
 * resolved values. `custom` starts from Studio dark; the athlete's three saved
 * colours replace it.
 */
export const SHARE_THEME_PRESETS = Object.freeze({
  dark: Object.freeze({
    label: 'Dark',
    bg: MIDNIGHT_TOKENS.bg,
    text: MIDNIGHT_TOKENS.text,
    accent: MIDNIGHT_TOKENS.accent,
  }),
  light: Object.freeze({
    label: 'Light',
    bg: LIGHT_TOKENS.bg,
    text: LIGHT_TOKENS.text,
    accent: LIGHT_TOKENS.accent,
  }),
  accent: Object.freeze({
    label: 'Accent',
    bg: MIDNIGHT_TOKENS['action-fill'],
    text: MIDNIGHT_TOKENS['action-ink'],
    accent: MIDNIGHT_TOKENS.accent,
  }),
  custom: Object.freeze({
    label: 'Custom',
    bg: MIDNIGHT_TOKENS.bg,
    text: MIDNIGHT_TOKENS.text,
    accent: MIDNIGHT_TOKENS.accent,
  }),
});

export const SHARE_THEME_ORDER = Object.freeze(['dark', 'light', 'accent', 'custom']);

/** Swatches are suggestions; every control also accepts the native picker. */
export const SHARE_COLOR_SWATCHES = Object.freeze({
  bg: Object.freeze([
    '#151614', '#20231F', '#0A0F1A', '#120B08', '#0C7E6D',
    '#F8F7F3', '#FFFFFF', '#EEEFE8',
  ]),
  text: Object.freeze([
    '#F3F2ED', '#FFFFFF', '#ACB0A8', '#9FE4CF', '#222523',
    '#10291F', '#FBBF24', '#F87171',
  ]),
  accent: Object.freeze([
    '#9FE4CF', '#087465', '#34D399', '#2BB8B0', '#FBBF24',
    '#FF9F5A', '#60A5FA', '#E873B9',
  ]),
});

/**
 * Resolve tokens now and again whenever the theme changes.
 * @param {(tokens: TokenMap, mode: string) => void} callback
 * @param {HTMLElement|null|undefined} [root]
 * @returns {() => void} unsubscribe
 */
export function useThemeTokens(callback, root = typeof document !== 'undefined' ? document.documentElement : null) {
  if (typeof callback !== 'function') return () => {};
  const fire = () => callback(resolveThemeTokens(root), activeMode(root));
  fire();
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('theme:changed', fire);
  return () => window.removeEventListener('theme:changed', fire);
}
