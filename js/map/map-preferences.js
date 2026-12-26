// @ts-check
// =============================================================================
// MAP PREFERENCES & TILE CONSENT (js/map/map-preferences.js)
//
// Local-only map presentation and consent policy. Interactive third-party map
// tiles are never requested until the athlete explicitly opts in once; the
// default is the private, offline route outline. No activity coordinates are
// ever sent to a tile provider — only standard viewport tile requests.
// =============================================================================
export const MAP_MODES = Object.freeze(['interactive', 'route', 'hidden']);
export const MAP_OVERLAYS = Object.freeze(['standard', 'pace', 'heartRate', 'elevation', 'speed']);

export const DEFAULT_MAP_PREFS = Object.freeze({
  mode: 'route',
  tileConsent: false,
  overlay: 'standard',
  tileTemplate: '',
});

export const MAP_PROVIDER_INFO = Object.freeze({
  id: 'openstreetmap',
  label: 'OpenStreetMap standard tiles',
  // OSM Foundation tile policy requires the current standard endpoint
  // without legacy {s} subdomains (https://operations.osmfoundation.org/policies/tiles/).
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
  maxZoom: 19,
});

/** Normalize a same-origin/self-hosted tile template; arbitrary remote hosts
 * are rejected so a restored backup cannot bypass the CSP/provider policy. */
export function safeTileTemplate(raw) {
  let text = '';
  try { text = String(raw ?? '').trim(); } catch { return ''; }
  if (!text || text.length > 220) return '';
  if (text.startsWith('//')) return '';
  if (!/^(?:\.\/|\/)[A-Za-z0-9_./{}?=&%-]*$/.test(text)) return '';
  if (text.includes('..') || !text.includes('{z}') || !text.includes('{x}') || !text.includes('{y}')) return '';
  return text;
}

export function normalizeMapPrefs(raw) {
  let source = {};
  try {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) source = raw;
    const mode = source.mode;
    const tileConsent = source.tileConsent;
    const overlay = source.overlay;
    const tileTemplate = source.tileTemplate;
    return {
      mode: MAP_MODES.includes(mode) ? mode : DEFAULT_MAP_PREFS.mode,
      tileConsent: tileConsent === true,
      overlay: MAP_OVERLAYS.includes(overlay) ? overlay : 'standard',
      tileTemplate: safeTileTemplate(tileTemplate),
    };
  } catch {
    // Throwing getters/unavailable storage-like objects fail closed.
    return { ...DEFAULT_MAP_PREFS };
  }
}

/**
 * Imported/cross-device map preferences may choose mode, overlay and a safe
 * self-hosted template, but explicit tile consent is device-local: it is never
 * carried in from a backup or profile import.
 */
export function normalizeImportedMapPrefs(raw) {
  return { ...normalizeMapPrefs(raw), tileConsent: false };
}

/** Copy state for backup/export with device-local tile consent cleared. */
export function stripDeviceLocalMapConsentForExport(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return state;
  const rawSettings = state.settings;
  if (!rawSettings || typeof rawSettings !== 'object' || Array.isArray(rawSettings)
    || !Object.prototype.hasOwnProperty.call(rawSettings, 'map') || rawSettings.map == null) {
    return state;
  }
  const settings = { ...rawSettings, map: normalizeImportedMapPrefs(rawSettings.map) };
  return { ...state, settings };
}

/**
 * Merge portable map presentation preferences. Explicit local non-default
 * choices win; imported interactive/overlay/template preferences fill gaps.
 * Tile consent always remains the local device's value.
 */
export function mergeMapPrefs(localRaw, importedRaw) {
  const local = normalizeMapPrefs(localRaw);
  const incoming = normalizeImportedMapPrefs(importedRaw);
  const mode = local.mode !== DEFAULT_MAP_PREFS.mode
    ? local.mode
    : (incoming.mode !== DEFAULT_MAP_PREFS.mode ? incoming.mode : local.mode);
  const overlay = local.overlay !== DEFAULT_MAP_PREFS.overlay
    ? local.overlay
    : (incoming.overlay !== DEFAULT_MAP_PREFS.overlay ? incoming.overlay : local.overlay);
  const tileTemplate = local.tileTemplate || incoming.tileTemplate || '';
  return normalizeMapPrefs({
    mode,
    overlay,
    tileTemplate,
    tileConsent: local.tileConsent === true,
  });
}

/**
 * After a full/in-place restore, keep the restored portable presentation
 * preferences while preserving only the existing device's local tile consent.
 * A revoked local consent therefore stays revoked; a fresh device stays
 * unconsented even if the backup carried interactive mode.
 */
export function restoreMapPrefsForDevice(importedRaw, localRaw) {
  const incoming = normalizeImportedMapPrefs(importedRaw);
  const local = normalizeMapPrefs(localRaw);
  return { ...incoming, tileConsent: local.tileConsent === true };
}

export function readMapPrefs(state) {
  return normalizeMapPrefs(state?.settings?.map);
}

/** Mutate only the device-local map preference object. */
export function writeMapPrefs(state, patch = {}) {
  if (!state || typeof state !== 'object') return normalizeMapPrefs(null);
  if (!state.settings || typeof state.settings !== 'object') state.settings = {};
  const current = normalizeMapPrefs(state.settings.map);
  const next = normalizeMapPrefs({ ...current, ...patch });
  state.settings.map = next;
  return next;
}

/** Only an explicit interactive choice + one-time consent may request tiles. */
export function canRequestMapTiles(prefs) {
  const clean = normalizeMapPrefs(prefs);
  return clean.mode === 'interactive' && clean.tileConsent === true;
}

export function mapModeLabel(mode) {
  if (mode === 'interactive') return 'Interactive map';
  if (mode === 'hidden') return 'Hidden';
  return 'Route only';
}

/** Resolver for the current allowed tile provider (default OSM or self-hosted). */
export function tileProviderFor(prefs) {
  const clean = normalizeMapPrefs(prefs);
  if (clean.tileTemplate) {
    return {
      id: 'self-hosted',
      label: 'Self-hosted map tiles',
      url: clean.tileTemplate,
      attribution: 'Self-hosted tiles &copy; OpenStreetMap contributors',
      maxZoom: 19,
      subdomains: 'abc',
    };
  }
  return { ...MAP_PROVIDER_INFO };
}

export const TILE_CONSENT_EXPLANATION = Object.freeze({
  title: 'Enable interactive map tiles?',
  message: 'Interactive maps download map tiles from OpenStreetMap so streets, paths, parks and water appear behind your route. The tile provider will see the approximate area you are viewing and your network address with each tile request. Your GPS track, workout sets, notes and personal data are never sent to the map provider. Route only stays fully offline; you can change this any time in the map controls.',
  confirmLabel: 'Enable map tiles',
  cancelLabel: 'Keep route only',
});
