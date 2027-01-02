// @ts-check
// =============================================================================
// STUDIO 3.0 — runtime appearance, seasonal layer and preference updates
//
// Reads appState.settings.studio3 (or derives compatible defaults from the
// legacy theme/palette fields), applies derived tokens to <html>, manages the
// optional local seasonal decoration layer, and subscribes to settings changes.
// Preferences stay device-local; no network, analytics or backend calls.
// =============================================================================
import {
  STUDIO3_ACCENTS, STUDIO3_ICONS, normalizeStudio3Prefs, studio3PrefsFromState,
  applyStudio3Tokens, resolveStudio3Mode, activeSeasonForDate, seasonDefinition,
  normalizeHexColor, effectiveSeasonalAppIcon,
} from '../theme/tokens.studio3.js';
import { getBackgroundBlob } from '../appearance/backgrounds.js';
import { settingsStore } from '../settings/store.js';
import { saveStateToLocalStorage } from '../state.js';
import { seasonGlyphSvg } from './art.js';

let _getState = () => null;
let _initialized = false;
let _mediaBound = false;
let _current = null;
let _previewSeason = null;
let _bgObjectUrl = null;
let _bgLoadedId = '';
let _bgRevision = 0;

function mediaPrefersDark() {
  try { return typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)').matches : false; } catch { return false; }
}
function prefersReducedMotion() {
  try {
    if (document.documentElement.dataset.reducedMotion === 'reduce') return true;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  } catch { /* ignore */ }
  return false;
}
function activeViewId() {
  return document.querySelector('.view-container.active')?.id || '';
}
function isTrainingSurface() {
  const view = activeViewId();
  if (view === 'view-workout') {
    const cockpit = document.getElementById('trainCockpit');
    const landing = document.getElementById('trainLanding');
    if (cockpit && !cockpit.hidden && cockpit.classList.contains('cockpit-session-active')) return true;
    if (landing && landing.hidden && cockpit && !cockpit.hidden) return true;
  }
  // Active GPS run / foreground run views (if rendered as an active overlay).
  if (document.querySelector('.run-session-active, .gps-run-active, #runTrackerModal.active, #runView.active')) return true;
  // A paused or running strength timer also counts as an active workout.
  if (document.querySelector('.cockpit-session-active')) return true;
  return false;
}
function seasonalDecorAllowed(prefs) {
  if (!_current?.seasonId) return false;
  if (prefersReducedMotion() && _current?.seasonAnimations === false) return true;
  if (isTrainingSurface() && !prefs.season.showDuringWorkouts) return false;
  if (document.activeElement?.closest?.('.share-studio, .actd-share-dialog')) return false;
  return true;
}
function seasonalSignature(prefs, seasonId, allowed) {
  return [seasonId || '', prefs.season.intensity, prefs.season.animations, allowed ? '1' : '0', prefersReducedMotion() ? 'reduce' : 'motion'].join('|');
}
function ensureSeasonLayer(prefs, seasonId, allowed) {
  const signature = seasonalSignature(prefs, seasonId, allowed);
  let layer = document.getElementById('studio3SeasonLayer');
  if (!allowed || !seasonId) { if (layer) layer.remove(); return; }
  if (layer && layer.dataset.signature === signature) return;
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'studio3SeasonLayer';
    layer.className = 's3-season-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(layer, document.body.firstChild);
  }
  layer.dataset.signature = signature;
  layer.dataset.season = seasonId;
  layer.dataset.intensity = prefs.season.intensity;
  const anim = prefs.season.animations !== false && !prefersReducedMotion();
  layer.className = `s3-season-layer s3-season-layer--${seasonId} is-${prefs.season.intensity}${anim ? '' : ' is-static'}`;
  const def = seasonDefinition(seasonId);
  if (!def) { layer.innerHTML = ''; return; }
  const subtleFlakes = [[7, 12, .5], [18, 34, .75], [32, 8, .55], [48, 42, .7], [64, 16, .5], [78, 30, .8], [91, 10, .6], [26, 67, .45], [58, 72, .5], [86, 64, .55]];
  const festiveFlakes = [[12, 52, .45], [38, 26, .6], [52, 18, .75], [68, 48, .5], [82, 56, .65], [95, 38, .45], [6, 76, .55], [44, 60, .5], [72, 82, .6], [28, 20, .4], [98, 18, .5], [56, 88, .45]];
  const flakes = prefs.season.intensity === 'festive' ? subtleFlakes.concat(festiveFlakes) : subtleFlakes;
  const snow = (seasonId === 'christmas' || seasonId === 'newyear')
    ? `<div class="s3-season-snow">${flakes.map((f, i) => `<span style="left:${f[0]}%;top:${f[1]}%;--sz:${f[2]}rem;--dur:${7 + (i % 10)}s;--delay:-${i * 1.1}s"></span>`).join('')}</div>`
    : '';
  layer.style.setProperty('--s3-season-secondary', def.secondary);
  layer.style.setProperty('--s3-season-glow', def.glow);
  layer.innerHTML =
    `<div class="s3-season-ribbon">${seasonGlyphSvg(seasonId, 'header')}</div>` +
    `<div class="s3-season-corner s3-season-corner--tl">${seasonGlyphSvg(seasonId, 'ornament')}</div>` +
    `<div class="s3-season-corner s3-season-corner--br">${seasonGlyphSvg(seasonId, 'ornament')}</div>` +
    snow;
}
export function decorateSeasonalRecap() {
  const recap = document.querySelector('.recap-overlay.active, #sessionRecapOverlay.active, .session-recap.active');
  if (!recap || !_current?.seasonId || !_current.decorAllowed) return;
  if (recap.querySelector('.s3-recap-celebration')) return;
  const def = seasonDefinition(_current.seasonId);
  if (!def) return;
  const copy = _current.seasonId === 'christmas' ? 'Workout complete — Merry Christmas from OpenHybrid.'
    : _current.seasonId === 'halloween' ? 'Workout complete — happy Halloween training.'
      : _current.seasonId === 'newyear' ? 'Workout complete — a strong start to the year.'
        : _current.seasonId === 'easter' ? 'Workout complete — enjoy the spring reset.'
          : 'Workout complete — happy birthday!';
  const el = document.createElement('div');
  el.className = `s3-recap-celebration s3-recap-celebration--${_current.seasonId}`;
  el.setAttribute('role', 'status');
  el.innerHTML = `${seasonGlyphSvg(_current.seasonId, 'ornament')}<span>${copy}</span>`;
  const host = recap.querySelector('.studio-recap-scroll, #sessionRecapScroll, .recap-scroll') || recap.firstElementChild || recap;
  host.insertBefore(el, host.firstChild);
}


function clearBackgroundUrl() {
  if (_bgObjectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try { URL.revokeObjectURL(_bgObjectUrl); } catch { /* ignore */ }
  }
  _bgObjectUrl = null;
  _bgLoadedId = '';
}

function ensureBackgroundLayer() {
  if (typeof document === 'undefined' || !document.body) return null;
  let layer = document.getElementById('s3BackgroundLayer');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 's3BackgroundLayer';
    layer.className = 's3-bg-layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML = '<div class="s3-bg-layer__image"></div><div class="s3-bg-layer__scrim"></div>';
    document.body.insertBefore(layer, document.body.firstChild);
  }
  return layer;
}

function setBackgroundStatus(root, status) {
  const changed = (root.dataset.s3Background || 'off') !== status;
  root.dataset.s3Background = status;
  if (changed && typeof document !== 'undefined' && typeof CustomEvent === 'function') {
    document.dispatchEvent(new CustomEvent('appearance:background-status', { detail: { status } }));
  }
}

function applyBackgroundProperties(root, prefs) {
  const bg = prefs.backgrounds;
  root.style.setProperty('--s3-bg-dim', String(Number(bg.dim) / 100));
  root.style.setProperty('--s3-bg-blur', `${Number(bg.blur)}px`);
  root.style.setProperty('--s3-bg-focus-x', `${Number(bg.focusX)}%`);
  root.style.setProperty('--s3-bg-focus-y', `${Number(bg.focusY)}%`);
  root.style.setProperty('--s3-bg-zoom', String(Number(bg.zoom) / 100));
  root.dataset.s3BgScope = bg.scope;
}

async function syncBackground(prefs, force = false) {
  if (typeof document === 'undefined' || !document.documentElement) return;
  if (typeof document !== 'undefined') ensureBackgroundLayer();
  const root = document.documentElement;
  applyBackgroundProperties(root, prefs);
  const activeId = prefs.backgrounds.activeId;
  if (!activeId) {
    const rev = ++_bgRevision;
    void rev;
    clearBackgroundUrl();
    setBackgroundStatus(root, 'off');
    root.style.removeProperty('--s3-user-bg-image');
    return;
  }
  if (!force && activeId === _bgLoadedId && _bgObjectUrl) {
    setBackgroundStatus(root, 'on');
    return;
  }
  const rev = ++_bgRevision;
  setBackgroundStatus(root, 'loading');
  const record = await getBackgroundBlob(activeId);
  if (rev !== _bgRevision) return;
  if (!record || !(record.blob instanceof Blob)) {
    clearBackgroundUrl();
    root.style.removeProperty('--s3-user-bg-image');
    setBackgroundStatus(root, 'missing');
    return;
  }
  const url = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(record.blob) : '';
  if (!url) {
    clearBackgroundUrl();
    setBackgroundStatus(root, 'missing');
    return;
  }
  clearBackgroundUrl();
  _bgObjectUrl = url;
  _bgLoadedId = activeId;
  root.style.setProperty('--s3-user-bg-image', `url("${url}")`);
  setBackgroundStatus(root, 'on');
}

/** Re-read binary background state (after an editor save/delete/pack import). */
export function refreshStudio3Background() {
  const state = _getState?.();
  const prefs = normalizeStudio3Prefs(studio3PrefsFromState(state));
  return syncBackground(prefs, true);
}

function apply(forceSeasonOverride = undefined) {
  if (typeof document === 'undefined' || !document.documentElement?.style?.setProperty) return null;
  const state = _getState?.();
  const prefs = normalizeStudio3Prefs(studio3PrefsFromState(state));
  const resolvedMode = resolveStudio3Mode(prefs.appearance.mode, mediaPrefersDark());
  const seasonId = _previewSeason || activeSeasonForDate(prefs, state, new Date());
  const decorBase = seasonId && !(isTrainingSurface() && !prefs.season.showDuringWorkouts);
  const palette = applyStudio3Tokens(document.documentElement, prefs, { resolvedMode, rawMode: prefs.appearance.mode, seasonId: decorBase && prefs.season.accentOverride ? seasonId : null, seasonOverlay: prefs.season.accentOverride });
  _current = { prefs, resolvedMode, seasonId, seasonAnimations: prefs.season.animations, decorAllowed: decorBase, lastTraining: isTrainingSurface() };
  document.documentElement.dataset.s3Readiness = prefs.home.readinessMode;
  void syncBackground(prefs);
  if (document.body) ensureSeasonLayer(prefs, seasonId, decorBase);
  if (document.body) document.body.dataset.s3Season = seasonId || '';
  document.documentElement.dataset.s3Season = seasonId || '';
  decorateSeasonalRecap();
  return palette;
}

/** Replace Studio 3 prefs through the validated settings store (or direct fallback for pure tests). */
export function updateStudio3Prefs(updater) {
  const state = _getState?.();
  if (!state) return null;
  const current = studio3PrefsFromState(state);
  const nextRaw = typeof updater === 'function' ? updater(current) : updater;
  const next = normalizeStudio3Prefs(nextRaw);
  const store = settingsStore();
  if (store?.get('studio3') !== undefined) {
    try { store.set('studio3', next, { source: 'studio3' }); }
    catch (err) { console.warn('Studio 3 preference save failed:', err); return null; }
  } else {
    if (!state.settings || typeof state.settings !== 'object') state.settings = {};
    state.settings.studio3 = next;
    try { void saveStateToLocalStorage(true); } catch { /* non-browser */ }
  }
  // Mirror legacy display fields for older screens and backups.
  const ap = next.appearance;
  const legacyTheme = ap.mode === 'light' ? 'light' : ap.mode === 'system' ? 'system' : 'dark';
  const legacyPalette = ap.accent === 'blue' ? 'slate' : ap.accent === 'forest' ? 'forest' : ap.accent === 'sunset' || ap.accent === 'amber' || ap.accent === 'crimson' ? 'ember' : 'midnight';
  try {
    if (settingsStore()?.get('theme') !== undefined) settingsStore().set('theme', legacyTheme, { save: false, source: 'studio3' });
    if (settingsStore()?.get('palette') !== undefined) settingsStore().set('palette', legacyPalette, { save: false, source: 'studio3' });
  } catch { /* non-fatal compatibility mirror */ }
  apply();
  return next;
}

/**
 * Reconcile the displayed Studio 3 app-icon preference with the native Android
 * launcher selection. On web/PWA there is no native bridge, so this is a no-op
 * and the icon page stays explicitly preview-only. Restoring a backup on a
 * different device therefore never silently applies another device's launcher.
 */
export function syncNativeLauncherIconPreference(state = _getState?.()) {
  if (!state || typeof window === 'undefined') return null;
  const bridge = /** @type {any} */ (window).HybridLauncherIconBridge;
  if (!bridge || typeof bridge.supported !== 'function' || typeof bridge.getSelected !== 'function') return null;
  let supported = false;
  let selected = null;
  try {
    supported = bridge.supported() === true;
    if (!supported) return null;
    selected = bridge.getSelected();
  } catch { return null; }
  if (!STUDIO3_ICONS.some((entry) => entry.id === selected)) return null;
  const current = studio3PrefsFromState(state);
  if (current.season.iconAuto === true) {
    // Seasonal automatic icons change the launcher entry for the active date
    // only; the athlete's chosen base appIcon stays untouched in storage.
    const target = effectiveSeasonalAppIcon(current, state, new Date());
    if (selected === target) return selected;
    if (typeof bridge.setIcon === 'function') {
      try {
        if (bridge.setIcon(target) !== true) return selected;
        if (typeof bridge.getSelected === 'function' && bridge.getSelected() !== target) return selected;
        return target;
      } catch { return selected; }
    }
    return selected;
  }
  if (current.appIcon === selected) return selected;
  const next = normalizeStudio3Prefs({ ...current, appIcon: selected });
  const store = settingsStore();
  if (store?.get('studio3') !== undefined) {
    try { store.set('studio3', next, { save: true, source: 'studio3-native-sync' }); }
    catch { return null; }
  } else if (state.settings) {
    state.settings.studio3 = next;
  }
  return selected;
}

export function studio3Snapshot() {
  const state = _getState?.();
  const prefs = normalizeStudio3Prefs(studio3PrefsFromState(state));
  return { prefs, resolvedMode: _current?.resolvedMode || resolveStudio3Mode(prefs.appearance.mode, mediaPrefersDark()), seasonId: _current?.seasonId || activeSeasonForDate(prefs, state, new Date()), decorAllowed: !!_current?.decorAllowed };
}

export function setStudio3SeasonPreview(seasonId) {
  _previewSeason = seasonId && seasonDefinition(seasonId) ? seasonId : null;
  apply();
  return _previewSeason;
}
export function studio3PreviewSeason() { return _previewSeason; }

/** Normalize/validate imported Studio 3 preference payloads (used by import sanitiser/tests). */
export function normalizeStudio3PreferencePayload(value) {
  return normalizeStudio3Prefs(value);
}

/** @param {{ getState: () => any }} options */
export function initStudio3(options) {
  _getState = options?.getState || _getState;
  if (_initialized) { apply(); return; }
  _initialized = true;
  syncNativeLauncherIconPreference(_getState?.());
  apply();
  document.addEventListener('settings:changed', (event) => {
    const detail = /** @type {CustomEvent} */ (event)?.detail || {};
    const keys = detail.keys;
    if (!Array.isArray(keys)) return;
    // Legacy Look & Home theme/palette controls remain supported: reflect their
    // changes into the Studio 3 preference object unless Studio 3 wrote them.
    if ((keys.includes('theme') || keys.includes('palette')) && detail.source !== 'studio3') {
      const state = _getState?.();
      if (state) {
        const current = studio3PrefsFromState(state);
        const legacyTheme = state.settings?.theme;
        const legacyPalette = state.settings?.palette;
        const next = normalizeStudio3Prefs(current);
        if (keys.includes('theme')) next.appearance.mode = ['light', 'dark', 'system'].includes(legacyTheme) ? legacyTheme : next.appearance.mode;
        if (keys.includes('palette')) {
          const mapped = legacyPalette === 'slate' ? 'blue' : legacyPalette === 'forest' ? 'forest' : legacyPalette === 'ember' ? 'sunset' : 'teal';
          if (next.appearance.accent !== 'custom') next.appearance.accent = mapped;
        }
        const store = settingsStore();
        if (store?.get('studio3') !== undefined) {
          try { store.set('studio3', next, { save: true, source: 'studio3-legacy-sync' }); } catch { /* validated fallback */ }
        } else if (state.settings) state.settings.studio3 = next;
      }
    }
    if (keys.includes('studio3') || keys.includes('theme') || keys.includes('palette') || keys.includes('birthDate') || keys.includes('textSize') || keys.includes('reducedMotion')) apply();
  });
  document.addEventListener('app:view-changed', () => setTimeout(apply, 0));
  document.addEventListener('appearance:backgrounds-changed', () => { refreshStudio3Background(); apply(); });
  document.addEventListener('app:storage-loaded', () => {
    syncNativeLauncherIconPreference(_getState?.());
    apply();
  });
  document.addEventListener('session:finished', () => setTimeout(() => { apply(); decorateSeasonalRecap(); }, 0));
  document.addEventListener('click', () => setTimeout(() => { if (isTrainingSurface() || activeViewId() === 'view-workout') apply(); }, 0));
  window.addEventListener('hashchange', () => setTimeout(apply, 0));
  if (!_mediaBound && typeof window !== 'undefined' && window.matchMedia) {
    _mediaBound = true;
    try {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      if (mq.addEventListener) mq.addEventListener('change', () => apply());
      const rm = window.matchMedia('(prefers-reduced-motion: reduce)');
      if (rm.addEventListener) rm.addEventListener('change', () => apply());
    } catch { /* ignore */ }
  }
  if (typeof MutationObserver !== 'undefined' && document.body) {
    const observer = new MutationObserver(() => {
      if (isTrainingSurface() !== !!_current?.lastTraining) apply();
      decorateSeasonalRecap();
    });
    try { observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] }); } catch { /* ignore */ }
  }
  if (typeof window !== 'undefined') {
    (/** @type {any} */ (window)).OpenHybridStudio3 = {
      refresh: apply,
      snapshot: studio3Snapshot,
      update: updateStudio3Prefs,
      accents: STUDIO3_ACCENTS,
      icons: STUDIO3_ICONS,
      validateHex: normalizeHexColor,
      syncNativeLauncherIconPreference,
      refreshBackground: refreshStudio3Background,
    };
  }
}
