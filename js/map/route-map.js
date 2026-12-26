// @ts-check
// =============================================================================
// INTERACTIVE ROUTE MAP (js/map/route-map.js)
//
// Progressive-enhancement Leaflet renderer for activity routes. Bundled
// Leaflet is loaded lazily only in explicit Interactive mode with one-time tile
// consent; otherwise the static SVG route outline stays in place with zero
// network requests. Route overlays, markers, laps and chart sync are all
// derived from the shared route model.
// =============================================================================
import { ensureLeaflet } from '../ui/leaflet-loader.js';
import { confirmModal } from '../ui/confirm-modal.js';
import { showToast } from '../state.js';
import {
  TILE_CONSENT_EXPLANATION, canRequestMapTiles, normalizeMapPrefs, readMapPrefs,
  safeTileTemplate, tileProviderFor, writeMapPrefs,
} from './map-preferences.js';
import {
  formatOverlayValue, routeOverlayColor, routeOverlayScale, routeOverlayValue,
} from './route-model.js';
import { resolveThemeTokens } from '../theme/tokens.js';

/** @type {Map<HTMLElement, {map:any, layers:any[], tiles:any|null, overlay?:string, lapLayer?:any, cleanup:Function[]}>} */
const LIVE = new Map();

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
}

function mapBounds(model) {
  const b = model?.bounds;
  if (!b) return null;
  const bounds = [[b.minLat, b.minLng], [b.maxLat, b.maxLng]];
  return bounds[0][0] === bounds[1][0] && bounds[0][1] === bounds[1][1]
    ? null : bounds;
}

/** Resolve a CSS custom property to a concrete colour for Leaflet/SVG APIs. */
function resolveMapColor(value, fallbackToken = 'accent') {
  const text = String(value || '').trim();
  if (text && !text.startsWith('var(')) return text;
  const token = text.startsWith('var(')
    ? text.slice(4, -1).split(',')[0].trim().replace(/^--/, '')
    : fallbackToken;
  try {
    if (typeof document !== 'undefined') {
      const computed = getComputedStyle(document.documentElement).getPropertyValue(`--${token}`).trim();
      if (computed) return computed;
    }
  } catch { /* fall back to resolved theme tokens */ }
  try {
    const tokens = resolveThemeTokens(typeof document !== 'undefined' ? document.documentElement : null);
    return tokens[token] || tokens[fallbackToken] || text || 'currentColor';
  } catch { return text || 'currentColor'; }
}

function accentColor() {
  return resolveMapColor('var(--accent)', 'accent');
}

function markerIcon(L, html, className = '') {
  return L.divIcon({
    className: `route-map-marker ${className}`.trim(),
    html,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });
}

function startFinishIcons(L) {
  return {
    start: L.divIcon({
      className: 'route-map-marker route-map-marker--start',
      html: '<span class="route-map-dot route-map-dot--start" aria-hidden="true"></span>',
      iconSize: [22, 22], iconAnchor: [11, 11],
    }),
    finish: L.divIcon({
      className: 'route-map-marker route-map-marker--finish',
      html: '<span class="route-map-dot route-map-dot--finish" aria-hidden="true"></span>',
      iconSize: [22, 22], iconAnchor: [11, 11],
    }),
  };
}

function arrowIcon(L, angle) {
  return L.divIcon({
    className: 'route-map-arrow-wrap',
    html: `<span class="route-map-arrow" style="transform:rotate(${angle.toFixed(1)}deg)" aria-hidden="true"></span>`,
    iconSize: [16, 16], iconAnchor: [8, 8],
  });
}

function angleBetween(a, b) {
  const y = b.lat - a.lat;
  const x = Math.cos((a.lat + b.lat) * Math.PI / 360) * (b.lng - a.lng);
  return Math.atan2(y, x) * 180 / Math.PI - 90;
}

function addRouteLayers(map, model, prefs, L, group) {
  const accent = accentColor();
  const overlay = prefs.overlay !== 'standard' && model.overlays.includes(prefs.overlay)
    ? prefs.overlay : 'standard';
  const scale = overlay === 'standard' ? null : routeOverlayScale(model, overlay);
  const addLine = (latlngs, options) => {
    if (!latlngs.length) return;
    const line = L.polyline(latlngs, options).addTo(group);
    return line;
  };
  if (model.pointCount === 1) {
    L.circleMarker([model.points[0].lat, model.points[0].lng], {
      radius: 7, color: resolveMapColor('var(--text)', 'text'), weight: 2, fillColor: accent, fillOpacity: 1,
    }).addTo(group);
  }
  for (const segment of model.segments) {
    const pts = segment.points;
    if (pts.length >= 2) {
      // Contrast casing beneath the accent/overlay line keeps the route legible
      // on both light and dark map tiles.
      addLine(pts.map((p) => [p.lat, p.lng]), {
        color: resolveMapColor('var(--overlay-scrim)', 'overlay-scrim'), weight: 8, opacity: 0.72, lineCap: 'round', lineJoin: 'round',
      });
      if (overlay === 'standard' || !scale?.domain) {
        addLine(pts.map((p) => [p.lat, p.lng]), {
          color: accent, weight: 4.5, opacity: 0.98, lineCap: 'round', lineJoin: 'round',
        });
      } else {
        let run = [];
        let runColor = null;
        const flush = () => {
          if (run.length >= 2) {
            addLine(run, {
              color: runColor || accent, weight: 5, opacity: 0.98, lineCap: 'round', lineJoin: 'round',
            });
          }
          run = [];
          runColor = null;
        };
        for (let i = 0; i < pts.length; i += 1) {
          const color = resolveMapColor(routeOverlayColor(scale, routeOverlayValue(pts[i], overlay)) || 'var(--accent)', 'accent');
          if (!run.length) {
            run = [[pts[i].lat, pts[i].lng]];
            runColor = color;
          } else if (color === runColor) {
            run.push([pts[i].lat, pts[i].lng]);
          } else {
            // Include the previous point so coloured chunks join without gaps.
            run.push([pts[i].lat, pts[i].lng]);
            flush();
            run = [[pts[i].lat, pts[i].lng]];
            runColor = color;
          }
        }
        flush();
      }
    } else if (pts.length === 1) {
      L.circleMarker([pts[0].lat, pts[0].lng], {
        radius: 6, color: resolveMapColor('var(--text)', 'text'), weight: 2, fillColor: accent, fillOpacity: 1,
      }).addTo(group);
    }
  }

  const icons = startFinishIcons(L);
  const allPoints = model.points;
  if (allPoints.length) {
    const first = allPoints[0];
    L.marker([first.lat, first.lng], { icon: icons.start, interactive: false, keyboard: false, zIndexOffset: 500 })
      .addTo(group);
    L.marker([first.lat, first.lng], {
      icon: markerIcon(L, '<span class="route-map-start-label">Start</span>', 'route-map-label-anchor'),
      interactive: false, keyboard: false,
    }).addTo(group);
  }
  if (allPoints.length >= 2) {
    const last = allPoints[allPoints.length - 1];
    L.marker([last.lat, last.lng], { icon: icons.finish, interactive: false, keyboard: false, zIndexOffset: 500 })
      .addTo(group);
    L.marker([last.lat, last.lng], {
      icon: markerIcon(L, '<span class="route-map-finish-label">Finish</span>', 'route-map-label-anchor'),
      interactive: false, keyboard: false,
    }).addTo(group);
  }

  // Distance markers (km/mi preference).
  for (const marker of model.distanceMarkers || []) {
    L.marker([marker.lat, marker.lng], {
      icon: markerIcon(L, `<span class="route-map-distance-label">${esc(marker.label)}</span>`, 'route-map-distance-anchor'),
      interactive: false, keyboard: false, zIndexOffset: 300,
    }).addTo(group);
  }

  // Compact direction chevrons along longer segments.
  for (const segment of model.segments) {
    const pts = segment.points;
    if (pts.length < 6) continue;
    const step = Math.max(5, Math.floor(pts.length / 5));
    for (let i = step; i < pts.length - 1; i += step) {
      L.marker([pts[i].lat, pts[i].lng], {
        icon: arrowIcon(L, angleBetween(pts[i - 1], pts[i + 1] || pts[i])),
        interactive: false, keyboard: false, zIndexOffset: 350,
      }).addTo(group);
    }
  }
  return overlay;
}

function updateLegend(section, model, prefs) {
  const legend = section.querySelector('[data-route-legend]');
  if (!legend) return;
  const overlay = prefs.overlay !== 'standard' && model.overlays.includes(prefs.overlay) ? prefs.overlay : 'standard';
  if (overlay === 'standard') {
    legend.hidden = true;
    legend.innerHTML = '';
    return;
  }
  const scale = routeOverlayScale(model, overlay);
  if (!scale.domain) { legend.hidden = true; legend.innerHTML = ''; return; }
  legend.hidden = false;
  const minLabel = formatOverlayValue(overlay, scale.domain[0], model.unit);
  const maxLabel = formatOverlayValue(overlay, scale.domain[1], model.unit);
  legend.innerHTML = `<div class="actd-map-legend__head"><strong>${esc(scale.label)}</strong><span>${esc(minLabel)} → ${esc(maxLabel)}</span></div>
    <div class="actd-map-legend__scale" role="img" aria-label="${esc(`${scale.label} colour scale from ${minLabel} to ${maxLabel}`)}">
      ${scale.stops.map((stop) => `<span class="actd-map-legend__stop" style="background:${esc(stop.color)}" title="${esc(formatOverlayValue(overlay, stop.value, model.unit))}"></span>`).join('')}
    </div>
    <div class="actd-map-legend__labels"><span>${esc(minLabel)}</span><span>${esc(maxLabel)}</span></div>`;
}

function setStatus(section, text, tone = '') {
  const status = section.querySelector('[data-route-map-status]');
  if (!status) return;
  status.textContent = text || '';
  status.hidden = !text;
  status.dataset.tone = tone;
}

function updateModeUi(section, model, prefs) {
  section.dataset.routeMode = prefs.mode;
  section.querySelectorAll('[data-action="map-mode"]').forEach((button) => {
    const active = button.getAttribute('data-map-mode') === prefs.mode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  const overlayBar = section.querySelector('[data-route-overlay-controls]');
  if (overlayBar) overlayBar.hidden = !(prefs.mode !== 'hidden' && Array.isArray(model?.overlays) && model.overlays.length > 1);
  section.querySelectorAll('[data-map-overlay]').forEach((button) => {
    const value = button.getAttribute('data-map-overlay');
    const active = value === prefs.overlay;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  const consentNotice = section.querySelector('[data-route-consent-note]');
  if (consentNotice) {
    consentNotice.hidden = !(prefs.mode === 'interactive' && !prefs.tileConsent);
  }
  const enableButton = section.querySelector('[data-action="enable-map-tiles"]');
  if (enableButton) {
    enableButton.hidden = !(prefs.mode === 'interactive' && !prefs.tileConsent);
  }
  const tools = section.querySelector('[data-route-map-tools]');
  if (tools) tools.hidden = prefs.mode !== 'interactive';
  const resetButton = section.querySelector('[data-action="route-map-reset"]');
  const expandButton = section.querySelector('[data-action="route-map-expand"]');
  if (resetButton) resetButton.hidden = !canRequestMapTiles(prefs);
  if (expandButton) expandButton.hidden = !canRequestMapTiles(prefs);
  const fallback = section.querySelector('[data-route-fallback]');
  if (fallback) fallback.hidden = prefs.mode === 'hidden';
  const leafletEl = section.querySelector('[data-route-leaflet]');
  if (leafletEl) leafletEl.hidden = !(prefs.mode === 'interactive' && prefs.tileConsent) || section.dataset.mapFallback === 'true';
  updateLegend(section, model, prefs);
}

function destroyContainer(container) {
  const live = LIVE.get(container);
  if (!live) return;
  try { live.cleanup.forEach((fn) => fn()); } catch { /* best effort */ }
  try { live.map?.remove(); } catch { /* best effort */ }
  LIVE.delete(container);
}

/** Remove any mounted route maps inside root (or all detached instances). */
export function destroyRouteMaps(root = null) {
  for (const [container] of [...LIVE.entries()]) {
    if (!root || !container.isConnected || root === document || root.contains?.(container)) {
      destroyContainer(container);
    }
  }
}

async function persistPrefs(options, patch, previousPrefs) {
  const state = options.getState?.() || options.state;
  if (!state) return false;
  const next = writeMapPrefs(state, patch);
  let saved = true;
  try {
    const result = await Promise.resolve(options.saveState?.(true));
    saved = result !== false;
  } catch { saved = false; }
  if (!saved) {
    writeMapPrefs(state, previousPrefs);
    showToast('Map preference couldn’t be saved — try again.', true);
    return false;
  }
  try { document.dispatchEvent(new CustomEvent('map:preferences-changed', { detail: { prefs: next } })); } catch { /* optional */ }
  return true;
}

async function askTileConsent(section, model, options) {
  const confirmed = await confirmModal({
    title: TILE_CONSENT_EXPLANATION.title,
    message: TILE_CONSENT_EXPLANATION.message,
    confirmLabel: TILE_CONSENT_EXPLANATION.confirmLabel,
    cancelLabel: TILE_CONSENT_EXPLANATION.cancelLabel,
  });
  if (!confirmed) return false;
  const state = options.getState?.() || options.state;
  const previous = state ? readMapPrefs(state) : null;
  const ok = await persistPrefs(options, { mode: 'interactive', tileConsent: true }, previous);
  if (!ok) return false;
  options.rerender?.();
  return true;
}

function nearestRoutePoint(model, elapsedSec) {
  if (!Number.isFinite(Number(elapsedSec))) return null;
  let best = null;
  let bestDistance = Infinity;
  for (const point of model.points) {
    if (point.elapsedSec == null) continue;
    const distance = Math.abs(point.elapsedSec - Number(elapsedSec));
    if (distance < bestDistance) { bestDistance = distance; best = point; }
  }
  return best;
}

function bindControls(section, model, prefs, options) {
  if (section.dataset.routeControlsBound === '1') return;
  section.dataset.routeControlsBound = '1';
  section.addEventListener('click', async (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const modeButton = target.closest('[data-action="map-mode"]');
    if (modeButton) {
      event.preventDefault();
      const mode = modeButton.getAttribute('data-map-mode');
      if (!['interactive', 'route', 'hidden'].includes(mode)) return;
      const state = options.getState?.() || options.state;
      const previous = state ? readMapPrefs(state) : normalizeMapPrefs(null);
      if (mode === previous.mode) return;
      if (mode === 'interactive' && !previous.tileConsent) {
        await askTileConsent(section, model, options);
        return;
      }
      if (await persistPrefs(options, { mode }, previous)) options.rerender?.();
      return;
    }
    if (target.closest('[data-action="enable-map-tiles"]')) {
      event.preventDefault();
      await askTileConsent(section, model, options);
      return;
    }
    const overlayButton = target.closest('[data-map-overlay]');
    if (overlayButton) {
      event.preventDefault();
      const overlay = overlayButton.getAttribute('data-map-overlay');
      if (!model.overlays.includes(overlay)) return;
      const state = options.getState?.() || options.state;
      const previous = state ? readMapPrefs(state) : normalizeMapPrefs(null);
      if (overlay === previous.overlay) return;
      if (await persistPrefs(options, { overlay }, previous)) options.rerender?.();
      return;
    }
    const lapButton = target.closest('[data-route-lap]');
    if (lapButton) {
      event.preventDefault();
      const index = Number(lapButton.getAttribute('data-route-lap'));
      const lap = model.laps.find((entry) => entry.index === index) || model.laps[index];
      section.querySelectorAll('[data-route-lap]').forEach((button) => {
        const active = button === lapButton;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      const live = LIVE.get(/** @type {HTMLElement|null} */ (section.querySelector('[data-route-leaflet]')));
      const L = /** @type {any} */ (window).L;
      if (live && lap && L) {
        if (live.lapLayer) { try { live.map.removeLayer(live.lapLayer); } catch { /* ignore */ } live.lapLayer = null; }
        const points = (lap.pointIndexes || []).map((i) => model.points[i]).filter(Boolean);
        if (points.length >= 2) {
          live.lapLayer = L.polyline(points.map((p) => [p.lat, p.lng]), {
            color: resolveMapColor('var(--warning)', 'warning'), weight: 7, opacity: 0.9, lineCap: 'round',
          }).addTo(live.map);
          try { live.map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), { padding: [28, 28], maxZoom: 17 }); } catch { /* ignore */ }
          setStatus(section, `Lap ${lap.lapNumber} highlighted on the map.`, 'info');
        } else {
          setStatus(section, `Lap ${lap.lapNumber} has no recorded GPS points to highlight.`, 'info');
        }
      }
      return;
    }
    if (target.closest('[data-action="route-map-reset"]')) {
      event.preventDefault();
      const live = LIVE.get(section.querySelector('[data-route-leaflet]'));
      if (!live) return;
      const bounds = mapBounds(model);
      if (bounds) live.map.fitBounds(bounds, { padding: [18, 18], maxZoom: 17 });
      else if (model.points[0]) live.map.setView([model.points[0].lat, model.points[0].lng], 15);
      return;
    }
    if (target.closest('[data-action="route-map-expand"]')) {
      event.preventDefault();
      const wrap = section.querySelector('[data-route-map-wrap]');
      if (!wrap) return;
      const expanded = !wrap.classList.contains('is-expanded');
      wrap.classList.toggle('is-expanded', expanded);
      wrap.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      const button = target.closest('[data-action="route-map-expand"]');
      if (button) {
        button.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        button.setAttribute('aria-label', expanded ? 'Exit full-screen map' : 'Expand map to full screen');
      }
      const live = LIVE.get(section.querySelector('[data-route-leaflet]'));
      setTimeout(() => { try { live?.map?.invalidateSize(); } catch { /* ignore */ } }, 60);
      return;
    }
  });
}

async function mountInteractive(section, model, prefs, options) {
  const leafletContainer = section.querySelector('[data-route-leaflet]');
  const fallback = section.querySelector('[data-route-fallback]');
  if (!leafletContainer || section.dataset.mapFallback === 'true') return;
  const provider = tileProviderFor(prefs);
  if (!canRequestMapTiles(prefs) || !provider.url) return;
  try {
    const L = await ensureLeaflet();
    if (!L || section.dataset.mapFallback === 'true' || !leafletContainer.isConnected) return;
    destroyContainer(leafletContainer);
    leafletContainer.innerHTML = '';
    leafletContainer.hidden = false;
    const map = L.map(leafletContainer, {
      zoomControl: true, dragging: true, touchZoom: true, scrollWheelZoom: true,
      doubleClickZoom: true, keyboard: true, boxZoom: false, tap: true,
      attributionControl: true, preferCanvas: false, fadeAnimation: false,
    });
    const group = L.layerGroup().addTo(map);
    const tileLayer = L.tileLayer(provider.url, {
      attribution: provider.attribution,
      maxZoom: provider.maxZoom || 19,
      ...(provider.subdomains ? { subdomains: provider.subdomains } : {}),
      preload: false,
      updateWhenIdle: true,
      updateWhenZooming: false,
      keepBuffer: 0,
      crossOrigin: false,
      detectRetina: false,
    });
    let tileFailures = 0;
    const onTileError = () => {
      tileFailures += 1;
      if (tileFailures === 1) {
        setStatus(section, 'Map tiles unavailable — showing the offline route outline.', 'warning');
      }
      if (tileFailures >= 2) {
        section.dataset.mapFallback = 'true';
        delete section.dataset.mapReady;
        try { map.removeLayer(tileLayer); } catch { /* ignore */ }
        leafletContainer.hidden = true;
        if (fallback) fallback.hidden = false;
      }
    };
    tileLayer.on('tileerror', onTileError);
    tileLayer.on('tileload', () => {
      if (tileFailures > 0) {
        tileFailures = 0;
        setStatus(section, '', '');
      }
    });
    tileLayer.addTo(map);

    const overlay = addRouteLayers(map, model, prefs, L, group);
    updateLegend(section, model, prefs);
    section.dataset.mapReady = 'true';
    if (fallback) fallback.hidden = true;
    const bounds = mapBounds(model);
    if (bounds) map.fitBounds(bounds, { padding: [22, 22], maxZoom: 17 });
    else if (model.points[0]) map.setView([model.points[0].lat, model.points[0].lng], 15);
    else map.setView([0, 0], 2);

    // Keep map tiles legible in both appearance modes without altering provider
    // data: dark appearance applies a CSS filter class to the tile pane.
    const applyTheme = () => {
      const dark = document.documentElement?.getAttribute('data-theme') !== 'light';
      leafletContainer.classList.toggle('route-map--dark', dark);
      leafletContainer.classList.toggle('route-map--light', !dark);
    };
    applyTheme();
    const themeObserver = typeof MutationObserver === 'function'
      ? new MutationObserver(applyTheme) : null;
    themeObserver?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-palette'] });

    // Chart inspection synchronisation: nearest timestamped route point gets a
    // visible position marker; a point outside the view is brought into view.
    let inspectMarker = null;
    const onChartSelect = (event) => {
      if (!section.isConnected) return;
      const x = Number(event?.detail?.x);
      if (!Number.isFinite(x)) return;
      const point = nearestRoutePoint(model, x);
      if (!point) return;
      if (!inspectMarker) {
        inspectMarker = L.circleMarker([point.lat, point.lng], {
          radius: 7, color: resolveMapColor('var(--text)', 'text'), weight: 2.5, fillColor: accentColor(), fillOpacity: 1,
          interactive: false,
        }).addTo(map);
      } else {
        inspectMarker.setLatLng([point.lat, point.lng]);
      }
      section.dataset.inspectElapsed = String(x);
      const mapBoundsNow = map.getBounds();
      if (!mapBoundsNow.contains([point.lat, point.lng])) {
        try { map.panTo([point.lat, point.lng], { animate: false }); } catch { /* ignore */ }
      }
    };
    document.addEventListener('ichart:select', onChartSelect);
    const onKeyDown = (event) => {
      const wrap = section.querySelector('[data-route-map-wrap]');
      if (event.key === 'Escape' && wrap?.classList.contains('is-expanded')) {
        // Escape exits full-screen map only; it must not also trigger the
        // global Back navigation while the athlete is closing the map.
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        wrap.classList.remove('is-expanded');
        wrap.setAttribute('aria-expanded', 'false');
        const expand = section.querySelector('[data-action="route-map-expand"]');
        expand?.setAttribute('aria-expanded', 'false');
        expand?.setAttribute('aria-label', 'Expand map to full screen');
        expand?.focus?.({ preventScroll: true });
        setTimeout(() => { try { map.invalidateSize(); } catch { /* ignore */ } }, 40);
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    const resizeObserver = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => { try { map.invalidateSize(); } catch { /* ignore */ } })
      : null;
    resizeObserver?.observe(leafletContainer);
    LIVE.set(leafletContainer, {
      map, tiles: tileLayer, layers: [group], overlay, lapLayer: null,
      cleanup: [
        () => tileLayer.off('tileerror', onTileError),
        () => document.removeEventListener('ichart:select', onChartSelect),
        () => document.removeEventListener('keydown', onKeyDown, true),
        () => themeObserver?.disconnect(),
        () => resizeObserver?.disconnect(),
      ],
    });
    setStatus(section, '', '');
    setTimeout(() => { try { map.invalidateSize(); } catch { /* ignore */ } }, 30);
  } catch {
    section.dataset.mapFallback = 'true';
    delete section.dataset.mapReady;
    if (fallback) fallback.hidden = false;
    const leafletEl = section.querySelector('[data-route-leaflet]');
    if (leafletEl) leafletEl.hidden = true;
    setStatus(section, 'Interactive map unavailable — showing the offline route outline.', 'warning');
  }
}

/**
 * Bind route-map controls and, when explicitly allowed, initialise Leaflet.
 * Safe to call after every detail paint.
 * @param {Element|Document|null} root
 * @param {{getState?:Function, state?:any, saveState?:Function, rerender?:Function, model?:any, models?:Map<string,any>}} [options]
 */
export function mountRouteMaps(root = document, options = {}) {
  if (typeof document === 'undefined' || !root?.querySelectorAll) return;
  const state = options.getState?.() || options.state || null;
  const prefs = readMapPrefs(state);
  root.querySelectorAll('[data-route-section]').forEach((section) => {
    try {
      const model = /** @type {any} */ (section)._routeModel
        || options.model
        || options.models?.get?.(section.getAttribute('data-route-key'));
      if (!model) return;
      bindControls(section, model, prefs, options);
      updateModeUi(section, model, prefs);
      if (prefs.mode === 'interactive' && prefs.tileConsent) {
        void mountInteractive(section, model, prefs, options);
      }
    } catch (error) { console.warn('Route map mount failed:', error); }
  });
}

/** Re-apply mode/legend state without re-initialising Leaflet (tests/helpers). */
export function refreshRouteMapPreferences(root = document, options = {}) {
  if (typeof document === 'undefined' || !root?.querySelectorAll) return;
  const state = options.getState?.() || options.state || null;
  const prefs = readMapPrefs(state);
  root.querySelectorAll('[data-route-section]').forEach((section) => {
    const model = /** @type {any} */ (section)._routeModel;
    if (model) updateModeUi(section, model, prefs);
  });
}

/** Validate a future self-hosted tile template for the same-origin CSP. */
export function isValidSelfHostedTileTemplate(template) {
  return !!safeTileTemplate(template);
}
