// @ts-check
// =============================================================================
// ROUTE MAP MODEL (js/map/route-model.js)
//
// Pure, DOM-free activity route preparation shared by the interactive map and
// the immediate offline SVG route fallback. Only recorded coordinates are used;
// pauses, missing fixes and implausible jumps break the line rather than drawing
// fabricated connections. No coordinates leave this module except into local
// Leaflet/SVG rendering.
// =============================================================================
import { gpsDistanceM } from '../gps/route-quality.js';

export const ROUTE_OVERLAY_LABELS = Object.freeze({
  standard: 'Standard route',
  pace: 'Pace',
  heartRate: 'Heart rate',
  elevation: 'Elevation',
  speed: 'Speed',
});

export const ROUTE_OVERLAY_UNITS = Object.freeze({
  standard: '',
  pace: '/km',
  heartRate: 'bpm',
  elevation: 'm',
  speed: 'km/h',
});

export const ROUTE_OVERLAY_COLORS = Object.freeze(['var(--data-1)', 'var(--data-2)', 'var(--data-3)', 'var(--data-4)', 'var(--data-5)']);

const finite = (value) => {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const validLatLng = (lat, lng) => lat != null && lng != null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
const round1 = (value) => Math.round(Number(value) * 10) / 10;
const round3 = (value) => Math.round(Number(value) * 1000) / 1000;

function maxPlausibleSpeed(activityType) {
  const type = String(activityType || '').toLowerCase();
  if (type === 'motocross' || type === 'motorcycling' || type === 'enduro') return 55;
  if (/cycl|bik|biking/.test(type)) return 30;
  if (/run|walk|hik/.test(type)) return 20;
  return 30;
}

function maxContinuityGapMs(activityType) {
  const type = String(activityType || '').toLowerCase();
  if (/cycl|bik|biking/.test(type)) return 45_000;
  return 30_000;
}

function pauseBetween(pauses, fromTs, toTs) {
  if (!Array.isArray(pauses) || !pauses.length) return false;
  for (const pause of pauses) {
    const start = finite(pause?.startTs);
    const end = finite(pause?.endTs) ?? Infinity;
    if (start == null) continue;
    if (toTs != null && fromTs != null && toTs >= start && fromTs <= end) return true;
    if (start >= fromTs && start <= toTs) return true;
  }
  return false;
}

function pointFromSample(sample, index, startTs) {
  const lat = finite(sample?.lat);
  const lng = finite(sample?.lng);
  if (!validLatLng(lat, lng)) return null;
  const timestamp = finite(sample?.timestamp);
  let elapsedSec = finite(sample?.elapsedSec);
  if (elapsedSec == null && timestamp != null && startTs != null) elapsedSec = (timestamp - startTs) / 1000;
  if (elapsedSec != null && elapsedSec < 0) elapsedSec = null;
  const speedMps = finite(sample?.speedMps);
  const hr = finite(sample?.hr);
  const altitudeM = finite(sample?.altitudeM);
  const cadence = finite(sample?.cadence);
  return {
    index,
    lat,
    lng,
    timestamp,
    elapsedSec: elapsedSec == null ? null : round3(elapsedSec),
    speedMps: speedMps != null && speedMps >= 0 ? round3(speedMps) : null,
    hr: hr != null ? round1(hr) : null,
    altitudeM: altitudeM != null ? round1(altitudeM) : null,
    cadence: cadence != null ? round1(cadence) : null,
    paceSecPerKm: speedMps != null && speedMps > 0.05 ? round1(1000 / speedMps) : null,
  };
}

/**
 * Build the route model used by both offline SVG and Leaflet.
 * @param {{
 *   samples?: any[], coordinates?: number[][], laps?: any[], pauses?: any[],
 *   unit?: 'km'|'mi', activityType?: string, startTs?: number|null,
 *   maxDistanceMarkers?: number,
 * }} input
 */
export function buildRouteModel(input = {}) {
  const samples = Array.isArray(input.samples) ? input.samples : [];
  const coordinates = Array.isArray(input.coordinates) ? input.coordinates : [];
  const unit = input.unit === 'mi' ? 'mi' : 'km';
  const activityType = String(input.activityType || 'other');
  const startTs = finite(input.startTs);
  const pauses = Array.isArray(input.pauses) ? input.pauses : [];
  const maxSpeed = maxPlausibleSpeed(activityType);
  const continuityGapMs = maxContinuityGapMs(activityType);
  const candidates = [];
  if (samples.length) {
    samples.forEach((sample, index) => {
      const point = pointFromSample(sample, index, startTs);
      candidates.push({ point, hadSample: true });
    });
  } else {
    coordinates.forEach((coord, index) => {
      const lat = finite(Array.isArray(coord) ? coord[0] : null);
      const lng = finite(Array.isArray(coord) ? coord[1] : null);
      candidates.push({
        point: validLatLng(lat, lng) ? {
          index, lat, lng, timestamp: null, elapsedSec: null, speedMps: null, hr: null,
          altitudeM: null, cadence: null, paceSecPerKm: null,
        } : null,
        hadSample: true,
      });
    });
  }

  /** @type {any[]} */
  const points = [];
  let segmentIndex = 0;
  let cumulativeM = 0;
  let previous = null;
  let sawMissing = false;
  let skipped = 0;
  let gapBreaks = 0;
  const segments = [];
  const currentSegment = () => {
    if (!segments.length || segments[segments.length - 1].segmentIndex !== segmentIndex) {
      segments.push({ segmentIndex, pointIndexes: [] });
    }
    return segments[segments.length - 1];
  };
  for (const candidate of candidates) {
    const point = candidate.point;
    if (!point) { skipped += 1; sawMissing = true; continue; }
    if (!previous) {
      const accepted = { ...point, distanceM: 0, cumulativeM: 0, segmentIndex };
      points.push(accepted);
      currentSegment().pointIndexes.push(points.length - 1);
      previous = accepted;
      sawMissing = false;
      continue;
    }
    const prevTs = previous.timestamp;
    const ts = point.timestamp;
    const dtMs = prevTs != null && ts != null ? ts - prevTs : null;
    const d = gpsDistanceM(previous, point);
    const paused = dtMs != null && pauseBetween(pauses, prevTs, ts);
    const timeGap = dtMs != null && dtMs > continuityGapMs;
    const missingGap = sawMissing;
    // Reject impossible teleports before accepting a segment start so a paused
    // interval cannot turn a GPS outlier into a stray route point.
    if (dtMs != null && dtMs > 0 && (d / (dtMs / 1000)) > maxSpeed) {
      skipped += 1;
      sawMissing = true;
      continue;
    }
    if (dtMs != null && dtMs <= 0 && d > 0.5) { skipped += 1; continue; }
    if (paused || timeGap || missingGap || (dtMs != null && dtMs < 0)) {
      if (dtMs == null || missingGap || paused || timeGap || dtMs < 0) {
        segmentIndex += 1;
        gapBreaks += 1;
      }
      const accepted = { ...point, distanceM: 0, cumulativeM, segmentIndex };
      points.push(accepted);
      currentSegment().pointIndexes.push(points.length - 1);
      previous = accepted;
      sawMissing = false;
      continue;
    }
    cumulativeM += d;
    const derivedSpeed = dtMs != null && dtMs > 0 ? d / (dtMs / 1000) : null;
    const speedMps = point.speedMps != null ? point.speedMps
      : (derivedSpeed != null && Number.isFinite(derivedSpeed) ? round3(derivedSpeed) : null);
    const accepted = {
      ...point,
      speedMps,
      paceSecPerKm: point.paceSecPerKm != null
        ? point.paceSecPerKm
        : (speedMps != null && speedMps > 0.05 ? round1(1000 / speedMps) : null),
      distanceM: round3(d),
      cumulativeM: round3(cumulativeM),
      segmentIndex,
    };
    points.push(accepted);
    currentSegment().pointIndexes.push(points.length - 1);
    previous = accepted;
    sawMissing = false;
  }

  // Keep empty segments out; segments reference points by index.
  const cleanSegments = segments
    .map((segment) => ({ ...segment, points: segment.pointIndexes.map((index) => points[index]).filter(Boolean) }))
    .filter((segment) => segment.points.length > 0);
  const hasLine = cleanSegments.some((segment) => segment.points.length >= 2);
  const maxDistanceM = cumulativeM;
  const intervalM = unit === 'mi' ? 1609.344 : 1000;
  const maxMarkers = Math.max(1, Math.min(80, Number(input.maxDistanceMarkers) || 50));
  const distanceMarkers = [];
  if (maxDistanceM >= intervalM) {
    for (let n = 1; n * intervalM <= maxDistanceM + 0.5 && distanceMarkers.length < maxMarkers; n += 1) {
      const target = n * intervalM;
      const point = points.find((candidate) => candidate.cumulativeM >= target)
        || points[points.length - 1];
      if (!point) break;
      distanceMarkers.push({
        count: n,
        distanceM: round1(target),
        label: `${n} ${unit}`,
        lat: point.lat,
        lng: point.lng,
        pointIndex: points.indexOf(point),
      });
    }
  }

  const laps = (Array.isArray(input.laps) ? input.laps : []).map((lap, index) => {
    const start = finite(lap?.startElapsedSec);
    const end = finite(lap?.endElapsedSec ?? (start != null && finite(lap?.durationSec) != null ? start + Number(lap.durationSec) : null));
    if (start == null && end == null) return null;
    const from = start ?? 0;
    const to = end ?? Infinity;
    const pointIndexes = [];
    points.forEach((point, pointIndex) => {
      if (point.elapsedSec != null && point.elapsedSec >= from && point.elapsedSec <= to) pointIndexes.push(pointIndex);
    });
    return {
      index,
      lapNumber: finite(lap?.repetitionNum) ?? index + 1,
      startElapsedSec: start,
      endElapsedSec: end,
      pointIndexes,
      startIndex: pointIndexes.length ? pointIndexes[0] : null,
      endIndex: pointIndexes.length ? pointIndexes[pointIndexes.length - 1] : null,
    };
  }).filter(Boolean);

  const hasPace = points.some((point) => point.paceSecPerKm != null);
  const hasHr = points.some((point) => point.hr != null);
  const hasElevation = points.some((point) => point.altitudeM != null);
  const hasSpeed = points.some((point) => point.speedMps != null);
  const typeKey = activityType.toLowerCase();
  const runLike = /run|walk|hik/.test(typeKey);
  const overlays = ['standard'];
  if (hasPace && runLike) overlays.push('pace');
  if (hasHr) overlays.push('heartRate');
  if (hasElevation) overlays.push('elevation');
  if (hasSpeed && !runLike) overlays.push('speed');
  if (hasSpeed && runLike && !hasPace) overlays.push('speed');

  const lats = points.map((point) => point.lat);
  const lngs = points.map((point) => point.lng);
  return {
    activityType,
    unit,
    points,
    segments: cleanSegments,
    pointCount: points.length,
    rawPointCount: candidates.length,
    skippedPointCount: skipped,
    gapBreaks,
    hasRoute: points.length > 0,
    hasLine,
    shortRoute: points.length > 0 && !hasLine,
    distanceM: round1(cumulativeM),
    distanceMeters: round3(cumulativeM),
    start: points[0] ? { lat: points[0].lat, lng: points[0].lng } : null,
    finish: points.length >= 2 ? { lat: points[points.length - 1].lat, lng: points[points.length - 1].lng } : null,
    bounds: points.length
      ? { minLat: Math.min(...lats), maxLat: Math.max(...lats), minLng: Math.min(...lngs), maxLng: Math.max(...lngs) }
      : null,
    distanceMarkers,
    laps,
    overlays,
    maxDistanceM: maxDistanceM > 0 ? round1(maxDistanceM) : 0,
  };
}

export function routeOverlayValue(point, overlay) {
  if (!point) return null;
  if (overlay === 'heartRate') return point.hr;
  if (overlay === 'elevation') return point.altitudeM;
  if (overlay === 'speed') return point.speedMps != null ? round1(point.speedMps * 3.6) : null;
  if (overlay === 'pace') return point.paceSecPerKm;
  return null;
}

/** Domain + accessible colour stops for one route overlay. */
export function routeOverlayScale(model, overlay) {
  if (!model || overlay === 'standard' || !Array.isArray(model.overlays) || !model.overlays.includes(overlay)) {
    return { overlay: 'standard', label: ROUTE_OVERLAY_LABELS.standard, unit: model?.unit || 'km', domain: null, stops: [], colors: [...ROUTE_OVERLAY_COLORS] };
  }
  const values = model.points
    .map((point) => routeOverlayValue(point, overlay))
    .filter((value) => value != null && Number.isFinite(value));
  if (!values.length) {
    return { overlay: 'standard', label: ROUTE_OVERLAY_LABELS.standard, unit: model.unit || 'km', domain: null, stops: [], colors: [...ROUTE_OVERLAY_COLORS] };
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const unit = overlay === 'pace' ? `/${model.unit === 'mi' ? 'mi' : 'km'}`
    : overlay === 'speed' ? (model.unit === 'mi' ? 'mph' : 'km/h') : ROUTE_OVERLAY_UNITS[overlay];
  const domain = max > min ? [min, max] : [min - 1, max + 1];
  const stops = ROUTE_OVERLAY_COLORS.map((color, index) => {
    const fraction = index / Math.max(1, ROUTE_OVERLAY_COLORS.length - 1);
    return { color, value: domain[0] + (domain[1] - domain[0]) * fraction };
  });
  return { overlay, label: ROUTE_OVERLAY_LABELS[overlay], unit, domain, min, max, stops, colors: [...ROUTE_OVERLAY_COLORS] };
}

export function formatOverlayValue(overlay, value, unit = 'km', { compact = false } = {}) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  const number = Number(value);
  if (overlay === 'pace') {
    const total = Math.max(0, Math.round(number));
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${mins}:${String(secs).padStart(2, '0')}/${unit === 'mi' ? 'mi' : 'km'}`;
  }
  if (overlay === 'heartRate') return `${Math.round(number)} bpm`;
  if (overlay === 'elevation') return `${Math.round(number)} m`;
  if (overlay === 'speed') return `${number.toFixed(1)} ${unit === 'mi' ? 'mph' : 'km/h'}`;
  return compact ? String(Math.round(number)) : String(number);
}

export function routeOverlayColor(scale, value) {
  if (!scale || !scale.domain || value == null || !Number.isFinite(value)) return null;
  const [min, max] = scale.domain;
  const fraction = max > min ? (value - min) / (max - min) : 0.5;
  const palette = scale.colors || ROUTE_OVERLAY_COLORS;
  const index = Math.max(0, Math.min(palette.length - 1, Math.round(fraction * (palette.length - 1))));
  return palette[Math.min(index, palette.length - 1)];
}

/** Immediate offline SVG route fallback (no Leaflet or network needed). */
export function routeOutlineSVG(model, { width = 320, height = 150, maxPoints = 480, overlay = 'standard' } = {}) {
  if (!model?.hasRoute || !Array.isArray(model.points) || !model.points.length) return null;
  const bounds = model.bounds || { minLat: model.points[0].lat, maxLat: model.points[0].lat, minLng: model.points[0].lng, maxLng: model.points[0].lng };
  const latSpan = Math.max(1e-6, bounds.maxLat - bounds.minLat);
  const lngSpan = Math.max(1e-6, bounds.maxLng - bounds.minLng);
  const pad = 14;
  const scale = Math.min((width - pad * 2) / lngSpan, (height - pad * 2) / latSpan);
  const drawW = lngSpan * scale;
  const drawH = latSpan * scale;
  const offsetX = (width - drawW) / 2;
  const offsetY = (height - drawH) / 2;
  const project = (point) => ({
    x: offsetX + (point.lng - bounds.minLng) * scale,
    y: offsetY + (bounds.maxLat - point.lat) * scale,
  });
  const activeOverlay = overlay !== 'standard' && Array.isArray(model.overlays) && model.overlays.includes(overlay)
    ? overlay : 'standard';
  const colourScale = activeOverlay === 'standard' ? null : routeOverlayScale(model, activeOverlay);
  const pathD = (pts) => pts.map((point, i) => {
    const p = project(point);
    return `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  }).join(' ');
  const lineHTML = (pts, stroke) => `<path d="${pathD(pts)}" fill="none" stroke="${stroke}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" data-overlay-line${activeOverlay !== 'standard' ? ` data-overlay="${activeOverlay}"` : ''}></path>`;
  const paths = [];
  for (const segment of model.segments || []) {
    const pts = segment.points.length > maxPoints
      ? segment.points.filter((_, i) => i % Math.ceil(segment.points.length / maxPoints) === 0 || i === segment.points.length - 1)
      : segment.points;
    if (!pts.length) continue;
    if (pts.length === 1) {
      const p = project(pts[0]);
      const fill = colourScale?.domain
        ? (routeOverlayColor(colourScale, routeOverlayValue(pts[0], activeOverlay)) || 'currentColor')
        : 'currentColor';
      paths.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5" fill="${fill}"></circle>`);
      continue;
    }
    if (!colourScale?.domain) {
      paths.push(lineHTML(pts, 'currentColor'));
      continue;
    }
    // Colour consecutive chunks by recorded overlay value, keeping endpoints
    // shared so no artificial gap appears between colour bands.
    let run = [pts[0]];
    let runColor = routeOverlayColor(colourScale, routeOverlayValue(pts[0], activeOverlay)) || 'currentColor';
    for (let i = 1; i < pts.length; i += 1) {
      const color = routeOverlayColor(colourScale, routeOverlayValue(pts[i], activeOverlay)) || 'currentColor';
      if (color === runColor) {
        run.push(pts[i]);
      } else {
        run.push(pts[i]);
        if (run.length >= 2) paths.push(lineHTML(run, runColor));
        run = [pts[i]];
        runColor = color;
      }
    }
    if (run.length >= 2) paths.push(lineHTML(run, runColor));
  }
  const start = model.points[0] ? project(model.points[0]) : null;
  const finishPoint = model.points[model.points.length - 1];
  const finish = model.points.length >= 2 && finishPoint ? project(finishPoint) : null;
  const markers = [];
  if (start) markers.push(`<circle cx="${start.x.toFixed(1)}" cy="${start.y.toFixed(1)}" r="4.2" class="route-start-dot"></circle>`);
  if (finish) markers.push(`<circle cx="${finish.x.toFixed(1)}" cy="${finish.y.toFixed(1)}" r="4.2" class="route-finish-dot"></circle>`);
  const body = paths.join('') + markers.join('');
  const label = activeOverlay === 'standard' ? 'Recorded route outline' : `Recorded route coloured by ${ROUTE_OVERLAY_LABELS[activeOverlay] || activeOverlay}`;
  return `<svg class="actd-route" viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}">${body}</svg>`;
}

/** Build from an assembled activity-detail model. */
export function buildActivityRouteModel(model) {
  if (!model) return null;
  const samples = Array.isArray(model.samples) ? model.samples : [];
  const coordinates = Array.isArray(model.routeCoordinates) ? model.routeCoordinates : [];
  // Prefer timestamped samples only when they actually carry coordinates;
  // otherwise fall back to the recording's retained route coordinates so a
  // stream without lat/lng never hides an existing route.
  const samplesHaveCoords = samples.some((sample) => sample && sample.lat != null && sample.lng != null);
  return buildRouteModel({
    samples: samplesHaveCoords ? samples : [],
    coordinates: samplesHaveCoords ? [] : coordinates,
    laps: model.laps,
    pauses: model.pauses,
    unit: model.unit,
    activityType: model.activityType || model.layoutType,
    startTs: model.startTs,
    maxDistanceMarkers: 50,
  });
}
