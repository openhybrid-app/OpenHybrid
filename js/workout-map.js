// ==========================================
// WORKOUT RUN MAP (workout-map.js)
// Renders the IndexedDB-stored GPS route for the active day via Leaflet.
// Extracted verbatim from workout.js renderWorkout(); logic unchanged.
// ==========================================
import { getMapFromDB } from './db.js';
import { ensureLeaflet } from './ui/leaflet-loader.js';
import { canRequestMapTiles, readMapPrefs, tileProviderFor } from './map/map-preferences.js';

// One Leaflet instance per container id (the cockpit map and the recap map are
// distinct surfaces and must not clobber each other).
const _mapInstances = {};

// Returns a colour string for a given pace relative to threshold.
// delta = secPerKm - thresholdSec: positive = slower, negative = faster.
function paceZoneColour(secPerKm, thresholdSec) {
  if (!thresholdSec) return '#f43f5e';
  const delta = secPerKm - thresholdSec;
  if (delta >  90) return '#22d3ee';  // cyan   — very easy
  if (delta >  30) return '#10b981';  // green  — easy
  if (delta > -30) return '#f59e0b';  // amber  — at threshold
  if (delta > -60) return '#f97316';  // orange — hard
  return '#ef4444';                   // red    — very hard
}

// Draws coloured polylines per km split onto an already-initialised map.
// splits: [{ coordsStartIdx, coordsEndIdx, time (sec) }]
// coords: [[lat, lng], …] full route array
function drawPaceSegments(map, coords, splits, thresholdSec) {
  for (const split of splits) {
    const segment = coords.slice(split.coordsStartIdx, split.coordsEndIdx + 1);
    if (segment.length < 2) continue;
    const secPerKm = split.time;  // time is already sec/km for a 1 km split
    const colour = paceZoneColour(secPerKm, thresholdSec);
    L.polyline(segment, { color: colour, weight: 5, opacity: 0.9 }).addTo(map);
  }
  // Draw the tail after the last full km in pink (no split data yet)
  const lastIdx = splits.length > 0 ? splits[splits.length - 1].coordsEndIdx : 0;
  if (lastIdx < coords.length - 1) {
    const tail = coords.slice(lastIdx);
    if (tail.length >= 2) {
      L.polyline(tail, { color: '#f43f5e', weight: 5, opacity: 0.9 }).addTo(map);
    }
  }
}

// hasDistance: pass the run's recorded distance (truthy => a run exists to map).
// options: { splits, thresholdSec, sessionId } — exact session identity avoids
// showing another route when two runs share the same program slot.
export function renderRunMap(wk, selectedDay, hasDistance, options = {}) {
  const containerId = options.containerId || 'runMapContainer';
  const runMapContainer = document.getElementById(containerId);
  if (!runMapContainer) return;

  const prefs = readMapPrefs(options.state);
  if (prefs.mode === 'hidden' || !hasDistance) {
    runMapContainer.style.display = 'none';
    runMapContainer.hidden = true;
    return;
  }

  getMapFromDB(wk, selectedDay, {
    activationId: options.activationId,
    sessionId: options.sessionId,
  }).then(async coords => {
    if (coords && coords.length > 0) {
      runMapContainer.hidden = false;
      runMapContainer.style.display = 'block';
      runMapContainer.classList.toggle('route-map-no-tiles', !canRequestMapTiles(prefs));
      try { await ensureLeaflet(); } catch { runMapContainer.style.display = 'none'; return; }
      setTimeout(() => {
        if (_mapInstances[containerId]) { _mapInstances[containerId].remove(); _mapInstances[containerId] = null; }
        runMapContainer.innerHTML = '';
        const map = L.map(containerId, {
          zoomControl: true, dragging: true, touchZoom: true, scrollWheelZoom: true,
          doubleClickZoom: true, attributionControl: canRequestMapTiles(prefs), fadeAnimation: false,
        });
        _mapInstances[containerId] = map;
        if (canRequestMapTiles(prefs)) {
          const provider = tileProviderFor(prefs);
          L.tileLayer(provider.url, {
            attribution: provider.attribution,
            maxZoom: provider.maxZoom || 19,
            ...(provider.subdomains ? { subdomains: provider.subdomains } : {}),
            preload: false, updateWhenIdle: true, keepBuffer: 0,
          }).addTo(map);
        }

        const { splits, thresholdSec } = options;
        const hasPaceData = splits && splits.length > 0 && splits[0].coordsStartIdx !== undefined;

        if (hasPaceData) {
          drawPaceSegments(map, coords, splits, thresholdSec);
        } else {
          L.polyline(coords, { color: 'var(--overlay-scrim)', weight: 8, opacity: 0.72, lineCap: 'round', lineJoin: 'round' }).addTo(map);
          L.polyline(coords, { color: '#f43f5e', weight: 4, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }).addTo(map);
        }

        const bounds = L.latLngBounds(coords);
        map.fitBounds(bounds, { padding: [10, 10], maxZoom: 17 });
        map.invalidateSize();
      }, 100);
    } else {
      runMapContainer.style.display = 'none';
      runMapContainer.hidden = true;
    }
  });
}
