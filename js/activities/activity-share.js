// @ts-check
// =============================================================================
// ACTIVITY SHARE CARD — local PNG share sheet with explicit privacy defaults.
//
// Defaults exclude raw GPS/route shapes, start/finish locations, notes, device
// serials and file names. The athlete may opt in to an unlabelled route shape
// and notes; serials/file names are never available to include.
// =============================================================================
import { icon } from '../ui/icons.js';
import { openManagedModal, closeManagedModal } from '../ui/modal-stack.js';
import { encodeCanvasPng, shareImageCanvas } from '../brain/pr-share.js';
import { normalizeShareStudioPrefs, defaultShareStudioPrefs } from '../share/studio-prefs.js';
import { studioPalette } from '../share/studio-render.js';
import { settingsStore } from '../settings/store.js';
import { formatPace } from '../analytics/utils.js';
import { formatRunDistance } from '../workout/run-units.js';
import {
  activityTypeDefinition, activityTypeLabel, normalizeActivityType,
} from './classification.js';
import { formatStatDuration, formatLocalClock } from './activity-detail.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

function wrapText(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) { line = next; continue; }
    if (line) lines.push(line);
    line = '';
    for (const ch of Array.from(word)) {
      if (line && ctx.measureText(line + ch).width > maxWidth) { lines.push(line); line = ch; }
      else line += ch;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

function downsampleRouteShape(coords, maxPoints = 160) {
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const valid = coords.filter((point) => Array.isArray(point) && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])));
  if (valid.length < 2) return null;
  const step = Math.max(1, Math.ceil(valid.length / maxPoints));
  const sampled = [];
  for (let i = 0; i < valid.length; i += step) sampled.push([Number(valid[i][0]), Number(valid[i][1])]);
  const last = valid[valid.length - 1];
  if (sampled[sampled.length - 1][0] !== Number(last[0]) || sampled[sampled.length - 1][1] !== Number(last[1])) sampled.push([Number(last[0]), Number(last[1])]);
  const lats = sampled.map((p) => p[0]);
  const lngs = sampled.map((p) => p[1]);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const latSpan = maxLat - minLat || 1;
  const lngSpan = maxLng - minLng || 1;
  // Normalised shape only (0..1) — raw coordinates never enter the share model.
  return {
    points: sampled.map(([lat, lng]) => ({
      x: (lng - minLng) / lngSpan,
      y: 1 - (lat - minLat) / latSpan,
    })),
    pointCount: sampled.length,
    rawPointCount: valid.length,
  };
}

function downsampleHr(samples, maxPoints = 140) {
  if (!Array.isArray(samples)) return [];
  const valid = [];
  let firstTs = null;
  for (const sample of samples) {
    if (!sample || sample.hr == null || !Number.isFinite(Number(sample.hr))) continue;
    const ts = Number(sample.timestamp);
    if (firstTs == null && Number.isFinite(ts)) firstTs = ts;
    let x = Number.isFinite(Number(sample.elapsedSec)) ? Number(sample.elapsedSec) : (Number.isFinite(ts) && firstTs != null ? (ts - firstTs) / 1000 : valid.length);
    if (!Number.isFinite(x) || x < 0) continue;
    valid.push({ x, value: Number(sample.hr) });
  }
  if (valid.length <= maxPoints) return valid;
  const buckets = Math.floor(maxPoints / 2);
  const minX = valid[0].x, maxX = valid[valid.length - 1].x;
  const span = Math.max(1e-9, maxX - minX);
  const byBucket = new Map();
  for (const point of valid) {
    const bucket = Math.min(buckets - 1, Math.floor(((point.x - minX) / span) * buckets));
    const entry = byBucket.get(bucket) || { min: point, max: point };
    if (point.value < entry.min.value) entry.min = point;
    if (point.value > entry.max.value) entry.max = point;
    byBucket.set(bucket, entry);
  }
  const selected = [];
  for (const bucket of [...byBucket.keys()].sort((a, b) => a - b)) {
    const entry = byBucket.get(bucket);
    if (entry.min === entry.max) selected.push(entry.min);
    else if (entry.min.x <= entry.max.x) selected.push(entry.min, entry.max);
    else selected.push(entry.max, entry.min);
  }
  return selected;
}

function activityNotes(activity, recording, state) {
  const week = state?.weeks?.[activity?.week];
  const runNotes = String(activity?.run?.notes || '').trim();
  const strengthNotes = String(week?.notes?.[activity?.day] || '').trim();
  const recordingNotes = String(recording?.notes || '').trim();
  return (recordingNotes || runNotes || strengthNotes).slice(0, 600);
}

/**
 * Build the privacy-controlled activity share model. By default no route, no
 * notes, no device/file metadata and no start/finish location data is present.
 */
export function buildActivityShareModel(state, activity, recording, stream, options = {}) {
  const include = {
    title: options.includeTitle !== false,
    date: options.includeDate !== false,
    metrics: options.includeMetrics !== false,
    heartRate: options.includeHeartRate !== false,
    route: options.includeRoute === true,
    notes: options.includeNotes === true,
    garmin: options.includeGarmin === true,
  };
  const type = normalizeActivityType(activity?.activityType || recording?.activityType || 'other');
  const def = activityTypeDefinition(type);
  const unit = state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
  const metrics = [];
  const add = (label, value) => { if (value && metrics.length < 6) metrics.push({ label, value: String(value) }); };
  if (include.metrics) {
    const duration = recording?.durationSec ?? recording?.elapsedSec;
    add('Time', formatStatDuration(duration));
    if (recording?.distanceM != null && recording.distanceM > 0) add(def.motorized ? 'Distance' : 'Distance', formatRunDistance(Number(recording.distanceM) / 1000, unit));
    if (def.kind === 'run' && recording?.avgPaceSecPerKm != null) add('Pace', formatPace(Number(recording.avgPaceSecPerKm), unit));
    else if (recording?.avgSpeedMps != null && recording.avgSpeedMps > 0) {
      const speed = unit === 'mi' ? Number(recording.avgSpeedMps) * 2.236936 : Number(recording.avgSpeedMps) * 3.6;
      add('Speed', `${speed.toFixed(1)} ${unit === 'mi' ? 'mph' : 'km/h'}`);
    }
    if (recording?.avgHR != null) add('Avg HR', `${Math.round(recording.avgHR)} bpm`);
    if (recording?.calories != null) add('Calories', `${Math.round(recording.calories)} kcal`);
    if (recording?.aerobicTrainingEffect != null) add('Aerobic TE', `${Math.round(Number(recording.aerobicTrainingEffect) * 10) / 10}`);
    if (metrics.length < 6 && recording?.totalAscentM != null) add('Elevation', `+${Math.round(recording.totalAscentM)} m`);
    if (metrics.length < 6 && recording?.avgPowerW != null) add('Avg power', `${Math.round(recording.avgPowerW)} W`);
  }
  const garminMetrics = [];
  if (include.garmin && recording) {
    const addGarmin = (label, value) => {
      if (value != null && value !== '' && garminMetrics.length < 8 && !metrics.some((metric) => metric.label === label)) {
        garminMetrics.push({ label, value: String(value) });
      }
    };
    addGarmin('Max HR', recording.maxHR != null ? `${Math.round(recording.maxHR)} bpm` : null);
    if (recording.activeCalories != null) addGarmin('Active calories', `${Math.round(recording.activeCalories)} kcal`);
    addGarmin('Aerobic TE', recording.aerobicTrainingEffect != null ? `${Math.round(Number(recording.aerobicTrainingEffect) * 10) / 10}` : null);
    addGarmin('Anaerobic TE', recording.anaerobicTrainingEffect != null ? `${Math.round(Number(recording.anaerobicTrainingEffect) * 10) / 10}` : null);
    if (recording.attachmentKind !== 'standalone' && activity?.kind === 'strength') {
      if (Number(activity.workingSets) > 0) addGarmin('Working sets', String(activity.workingSets));
      if (Array.isArray(activity.exercises) && activity.exercises.length) addGarmin('Exercises', String(activity.exercises.length));
      if (Number(activity.volume) > 0) addGarmin('Volume', `${Math.round(fromCanonicalWeight(activity.volume, state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg') || 0).toLocaleString()} ${state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg'}`);
    }
  }
  const hrSeries = include.heartRate ? downsampleHr(stream?.samples || []) : [];
  const zones = include.heartRate && recording?.hrZones?.zones?.length
    ? recording.hrZones.zones.map((zone, index) => ({
      zone: Number(zone.zone) || index + 1,
      seconds: Math.max(0, Number(zone.seconds) || 0),
      pct: Math.max(0, Math.min(100, Number(zone.pct) || 0)),
    })).filter((zone) => zone.seconds > 0)
    : [];
  const routeShape = include.route ? downsampleRouteShape(stream?.routeCoordinates || []) : null;
  const notes = include.notes ? activityNotes(activity, recording, state) : '';
  const dateISO = activity?.localDate || recording?.localDate || '';
  const dateLabel = dateISO ? new Date(`${dateISO}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const title = include.title ? String(activity?.title || recording?.originalTitle || recording?.title || activityTypeLabel(type)) : '';
  const typeLabel = activityTypeLabel(type);
  const startClock = formatLocalClock(recording?.startTs, recording?.timeZoneOffsetMinutes);
  const model = {
    title,
    dateLabel: include.date ? dateLabel : '',
    dateISO: include.date ? dateISO : '',
    startClock: include.date ? startClock : '',
    typeLabel,
    typeIcon: def.icon || 'activity',
    motorized: def.motorized,
    metrics,
    garminMetrics,
    recordingIncludedLabel: recording?.provider?.provider === 'garmin'
      ? 'GARMIN RECORDING · INCLUDED BY YOU'
      : 'RECORDING MEASUREMENTS · INCLUDED BY YOU',
    hrSeries,
    hrSummary: include.heartRate ? { avg: recording?.avgHR ?? null, max: recording?.maxHR ?? null } : { avg: null, max: null },
    hrZones: zones,
    routeShape,
    notes,
    include,
    caption: '',
    privacy: {
      routeIncluded: !!routeShape,
      notesIncluded: !!notes,
      neverIncluded: ['device serial numbers', 'file names', 'start/finish locations', 'raw GPS coordinates'],
    },
  };
  const captionParts = [title || typeLabel];
  if (model.dateLabel) captionParts.push(model.dateLabel);
  if (metrics.length) captionParts.push(metrics.map((metric) => `${metric.label} ${metric.value}`).join(' · '));
  if (include.garmin && garminMetrics.length) captionParts.push(garminMetrics.map((metric) => `${metric.label} ${metric.value}`).join(' · '));
  model.caption = captionParts.join(' — ').slice(0, 500);
  return model;
}

const CARD_W = 540;
const CARD_H_MIN = 600;

/** Draw the activity card on a 2× canvas; palette follows the athlete's Share Studio theme. */
export function drawActivityShareCard(canvas, model, rawPrefs = defaultShareStudioPrefs()) {
  const prefs = normalizeShareStudioPrefs(rawPrefs);
  const palette = studioPalette(prefs);
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return { width: CARD_W * 2, height: CARD_H_MIN * 2 };
  const SCALE = 2;
  const resetContext = (height) => {
    canvas.width = CARD_W * SCALE;
    canvas.height = height * SCALE;
    ctx.setTransform?.(1, 0, 0, 1, 0, 0);
    ctx.scale?.(SCALE, SCALE);
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  };
  // First pass measures text-dependent heights so the exported PNG has no dead
  // blank half-card when optional sections are left out.
  resetContext(760);
  const margin = 34;
  const width = CARD_W - margin * 2;
  ctx.font = '820 30px system-ui, sans-serif';
  const titleLines = model.title ? wrapText(ctx, model.title, width, 2) : [];
  const metricCols = model.metrics.length <= 4 && model.metrics.length > 0 ? 2 : 3;
  const metricRows = model.metrics.length ? Math.ceil(model.metrics.length / metricCols) : 0;
  const metricHeight = model.metrics.length ? metricRows * 54 + 6 : 0; // changed to 56? keep compact
  const notesLines = model.notes ? (() => {
    ctx.font = '540 12.5px system-ui, sans-serif';
    return wrapText(ctx, model.notes, width, 3);
  })() : [];
  let contentBottom = 56;
  if (model.title) contentBottom += titleLines.length * 34 + 2;
  contentBottom += 24 + 16;
  if (model.metrics.length) contentBottom += metricRows * 56 + 4;
  const garminRows = model.garminMetrics?.length ? Math.ceil(model.garminMetrics.length / 2) : 0;
  if (garminRows) contentBottom += 22 + garminRows * 44 + 6;
  if (model.hrSeries.length) contentBottom += 18 + 74 + 14 + (model.hrZones.length ? 16 : 0);
  if (model.routeShape?.points?.length) contentBottom += 18 + 108 + 10;
  if (model.notes) contentBottom += 17 + notesLines.length * 17 + 6;
  const CARD_H = Math.max(CARD_H_MIN, contentBottom + 54);
  resetContext(CARD_H);
  let y = 30;
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  // Header brand + date
  ctx.fillStyle = palette.accent;
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.fillText('OPENHYBRID · ACTIVITY', margin, y);
  if (model.dateLabel) {
    ctx.textAlign = 'right';
    ctx.fillStyle = palette.text;
    ctx.globalAlpha = 0.72;
    ctx.font = '650 11px system-ui, sans-serif';
    ctx.fillText(model.dateLabel, CARD_W - margin, y);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }
  y += 26;
  if (model.title) {
    ctx.fillStyle = palette.text;
    ctx.font = '820 30px system-ui, sans-serif';
    for (const line of titleLines) { ctx.fillText(line, margin, y); y += 34; }
    y += 2;
  }
  ctx.fillStyle = palette.accent;
  ctx.font = '750 12px system-ui, sans-serif';
  ctx.fillText([model.typeLabel, model.startClock ? `${model.startClock} local` : ''].filter(Boolean).join(' · '), margin, y);
  y += 24;
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = palette.text;
  ctx.fillRect(margin, y, width, 1);
  ctx.globalAlpha = 1;
  y += 16;

  if (model.metrics.length) {
    const cols = metricCols;
    const gutter = 12;
    const columnWidth = (width - gutter * (cols - 1)) / cols;
    for (let r = 0; r < metricRows; r += 1) {
      const rowMetrics = model.metrics.slice(r * cols, (r + 1) * cols);
      rowMetrics.forEach((metric, c) => {
        const x = margin + c * (columnWidth + gutter);
        ctx.fillStyle = palette.text;
        ctx.font = '800 21px system-ui, sans-serif';
        const valueLines = wrapText(ctx, metric.value, columnWidth, 1);
        ctx.fillText(valueLines[0] || '', x, y);
        ctx.globalAlpha = 0.62;
        ctx.font = '700 9.5px system-ui, sans-serif';
        ctx.fillText(metric.label.toUpperCase(), x, y + 27);
        ctx.globalAlpha = 1;
      });
      y += 56;
    }
    y += 4;
  }

  if (model.garminMetrics?.length) {
    ctx.fillStyle = palette.accent;
    ctx.font = '760 11px system-ui, sans-serif';
    ctx.fillText(model.recordingIncludedLabel || 'RECORDING MEASUREMENTS · INCLUDED BY YOU', margin, y);
    y += 20;
    const cols = 2;
    const gutter = 12;
    const columnWidth = (width - gutter * (cols - 1)) / cols;
    for (let r = 0; r < garminRows; r += 1) {
      model.garminMetrics.slice(r * cols, (r + 1) * cols).forEach((metric, c) => {
        const x = margin + c * (columnWidth + gutter);
        ctx.fillStyle = palette.text;
        ctx.font = '800 17px system-ui, sans-serif';
        ctx.fillText(wrapText(ctx, metric.value, columnWidth, 1)[0] || '', x, y);
        ctx.globalAlpha = 0.62;
        ctx.font = '700 9px system-ui, sans-serif';
        ctx.fillText(String(metric.label).toUpperCase(), x, y + 21);
        ctx.globalAlpha = 1;
      });
      y += 44;
    }
    y += 6;
  }

  if (model.hrSeries.length) {
    ctx.fillStyle = palette.accent;
    ctx.font = '760 11px system-ui, sans-serif';
    ctx.fillText('HEART RATE', margin, y);
    if (model.hrSummary.avg != null) {
      ctx.textAlign = 'right';
      ctx.fillStyle = palette.text;
      ctx.globalAlpha = 0.72;
      ctx.font = '650 10.5px system-ui, sans-serif';
      ctx.fillText(`avg ${Math.round(model.hrSummary.avg)} bpm${model.hrSummary.max != null ? ` · max ${Math.round(model.hrSummary.max)}` : ''}`, CARD_W - margin, y);
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
    }
    y += 18;
    const chartH = 74;
    const values = model.hrSeries.map((point) => point.value);
    const min = Math.min(...values), max = Math.max(...values);
    const span = Math.max(1, max - min);
    const xMin = model.hrSeries[0].x, xMax = model.hrSeries[model.hrSeries.length - 1].x;
    const xSpan = Math.max(1e-9, xMax - xMin);
    const coords = model.hrSeries.map((point) => ({
      x: margin + ((point.x - xMin) / xSpan) * width,
      y: y + chartH - ((point.value - min) / span) * chartH,
    }));
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    if (coords.length) {
      ctx.moveTo(coords[0].x, y + chartH);
      for (const point of coords) ctx.lineTo(point.x, point.y);
      ctx.lineTo(coords[coords.length - 1].x, y + chartH);
      ctx.closePath();
      ctx.fill?.();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    coords.forEach((point, index) => { if (index === 0) ctx.moveTo(point.x, point.y); else ctx.lineTo(point.x, point.y); });
    ctx.stroke?.();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = palette.text;
    ctx.fillRect(margin, y + chartH + 1, width, 1);
    ctx.globalAlpha = 1;
    y += chartH + 14;
    if (model.hrZones.length) {
      const total = model.hrZones.reduce((sum, zone) => sum + zone.seconds, 0) || 1;
      let x = margin;
      model.hrZones.forEach((zone, index) => {
        const w = Math.max(2, (zone.seconds / total) * width);
        ctx.globalAlpha = 0.28 + Math.min(4, index) * 0.14;
        ctx.fillStyle = palette.accent;
        ctx.fillRect(x, y, Math.min(w, margin + width - x), 8);
        ctx.globalAlpha = 1;
        x += w;
      });
      y += 16;
    }
  }

  if (model.routeShape?.points?.length) {
    ctx.fillStyle = palette.accent;
    ctx.font = '760 11px system-ui, sans-serif';
    ctx.fillText('ROUTE SHAPE · NO MAP OR LOCATIONS', margin, y);
    y += 18;
    const boxH = 108;
    const points = model.routeShape.points;
    const pad = 12;
    const drawW = width - pad * 2;
    const drawH = boxH - pad * 2;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    points.forEach((point, index) => {
      const x = margin + pad + (Number(point.x) || 0) * drawW;
      const py = y + pad + (Number(point.y) || 0) * drawH;
      if (index === 0) ctx.moveTo(x, py); else ctx.lineTo(x, py);
    });
    ctx.stroke?.();
    y += boxH + 10;
  }

  if (model.notes) {
    ctx.fillStyle = palette.accent;
    ctx.font = '760 11px system-ui, sans-serif';
    ctx.fillText('NOTES · INCLUDED BY YOU', margin, y);
    y += 17;
    ctx.fillStyle = palette.text;
    ctx.globalAlpha = 0.86;
    ctx.font = '540 12.5px system-ui, sans-serif';
    for (const line of notesLines) { ctx.fillText(line, margin, y); y += 17; }
    ctx.globalAlpha = 1;
  }

  // Footer pinned to the bottom so the card height stays constant.
  const footerY = CARD_H - 34;
  ctx.globalAlpha = 0.26;
  ctx.fillStyle = palette.text;
  ctx.fillRect(margin, footerY - 12, width, 1);
  ctx.globalAlpha = 0.68;
  ctx.font = '650 9.5px system-ui, sans-serif';
  ctx.fillText('OPENHYBRID · ON-DEVICE ACTIVITY', margin, footerY);
  ctx.textAlign = 'right';
  ctx.fillText(model.motorized ? 'MOTORISED ACTIVITY' : 'TRAINING LOG', CARD_W - margin, footerY);
  ctx.textAlign = 'left';
  ctx.globalAlpha = 1;
  return { width: CARD_W * 2, height: CARD_H * 2 };
}

export function activityShareFilename() {
  return 'openhybrid-workout.png';
}

/**
 * Open the local share sheet. Never uploads: PNG encoding, download and the
 * native share sheet all happen on this device.
 * @param {{ state:any, activity:any, recording:any, stream:any, showToast?:(message:string,isError?:boolean)=>void }} options
 */
export function openActivityShareSheet({ state, activity, recording, stream, showToast = (_message, _error) => {} }) {
  if (typeof document === 'undefined' || !activity || !recording) return;
  const overlay = document.createElement('div');
  overlay.className = 'actd-share-overlay';
  const sheet = document.createElement('div');
  sheet.className = 'actd-share-dialog';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'actdShareTitle');
  const fullNotes = activityNotes(activity, recording, state);
  const hasRoute = Array.isArray(stream?.routeCoordinates) && stream.routeCoordinates.length >= 2;
  const options = {
    includeTitle: true, includeDate: true, includeMetrics: true,
    includeHeartRate: true, includeRoute: false, includeNotes: false,
    includeGarmin: false,
  };
  sheet.innerHTML = `
    <header class="actd-share-head">
      <div><p class="actd-share-kicker">Share activity</p><h2 id="actdShareTitle">${esc(activity.title || 'Activity')}</h2></div>
      <button type="button" class="actd-share-close" data-share-action="close" aria-label="Close share sheet">${icon('close', { size: 18 })}</button>
    </header>
    <div class="actd-share-body">
      <div class="actd-share-preview">
        <canvas class="actd-share-canvas" role="img" aria-label="Activity share card preview"></canvas>
        <p class="actd-share-status" role="status" aria-live="polite"></p>
      </div>
      <fieldset class="actd-share-options">
        <legend>Include in image</legend>
        <label class="actd-share-check"><input type="checkbox" data-share-option="includeTitle" checked><span>Workout name</span></label>
        <label class="actd-share-check"><input type="checkbox" data-share-option="includeDate" checked><span>Date and start time</span></label>
        <label class="actd-share-check"><input type="checkbox" data-share-option="includeMetrics" checked><span>Metrics</span></label>
        <label class="actd-share-check"><input type="checkbox" data-share-option="includeHeartRate" checked ${stream ? '' : 'disabled'}><span>Heart-rate chart &amp; zones</span></label>
        <label class="actd-share-check"><input type="checkbox" data-share-option="includeRoute" ${hasRoute ? '' : 'disabled'}><span>Route shape (no map or locations)</span></label>
        <label class="actd-share-check"><input type="checkbox" data-share-option="includeNotes" ${fullNotes ? '' : 'disabled'}><span>Workout notes</span></label>
        <label class="actd-share-check"><input type="checkbox" data-share-option="includeGarmin" ${recording ? '' : 'disabled'}><span>${esc(recording?.provider?.provider === 'garmin' ? 'Garmin measurements' : 'Extra recording measurements')} (max HR, calories, TE, strength summary)</span></label>
        <p class="actd-share-privacy">Off by default: route shapes, notes and extra Garmin measurements. Never included: device serial numbers, file names, start/finish locations or raw GPS coordinates. Everything stays on this device.</p>
      </fieldset>
    </div>
    <footer class="actd-share-foot">
      <button type="button" class="actd-share-btn actd-share-btn--ghost" data-share-action="close">Cancel</button>
      <button type="button" class="actd-share-btn actd-share-btn--ghost" data-share-action="download">Download PNG</button>
      <button type="button" class="actd-share-btn actd-share-btn--primary" data-share-action="share">Share PNG</button>
    </footer>`;
  overlay.appendChild(sheet);
  document.body.appendChild(overlay);
  const canvas = /** @type {HTMLCanvasElement} */ (sheet.querySelector('.actd-share-canvas'));
  const status = /** @type {HTMLElement} */ (sheet.querySelector('.actd-share-status'));
  let currentModel = null;
  let done = false;
  const prefs = (() => {
    try { return normalizeShareStudioPrefs(settingsStore()?.get('shareStudio') || defaultShareStudioPrefs()); }
    catch { return defaultShareStudioPrefs(); }
  })();
  const redraw = () => {
    currentModel = buildActivityShareModel(state, activity, recording, stream, options);
    drawActivityShareCard(canvas, currentModel, prefs);
    canvas.setAttribute('aria-label', [
      currentModel.title || currentModel.typeLabel, currentModel.dateLabel,
      ...currentModel.metrics.map((metric) => `${metric.label} ${metric.value}`),
    ].filter(Boolean).join(' · '));
    status.textContent = '';
  };
  const close = () => {
    if (done) return;
    done = true;
    closeManagedModal(overlay);
    overlay.remove();
  };
  const exportImage = async (kind) => {
    if (!currentModel) redraw();
    status.textContent = 'Preparing PNG…';
    try {
      const png = await encodeCanvasPng(canvas);
      await shareImageCanvas(canvas, {
        filename: activityShareFilename(),
        caption: currentModel.caption,
        title: currentModel.title || currentModel.typeLabel,
        png,
        downloadOnly: kind === 'download',
        savedMessage: 'Activity card saved',
        toast: (message, isError) => {
          status.textContent = message;
          if (isError) showToast?.(message, true);
        },
      });
      if (kind === 'download') status.textContent = 'Activity card saved';
    } catch {
      status.textContent = 'Could not prepare the PNG on this device.';
    }
  };
  overlay.addEventListener('click', (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (target === overlay) { close(); return; }
    const shareCommand = target.closest('[data-share-action]')?.getAttribute('data-share-action');
    if (shareCommand === 'close' || shareCommand === 'cancel') close();
    else if (shareCommand === 'download') void exportImage('download');
    else if (shareCommand === 'share') void exportImage('share');
  });
  sheet.addEventListener('change', (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    const option = input?.getAttribute?.('data-share-option');
    if (!option || !(option in options) || input.disabled) return;
    options[option] = input.checked;
    redraw();
  });
  openManagedModal(overlay, {
    initialFocus: '[data-share-action="close"]',
    onRequestClose: close,
  });
  redraw();
  requestAnimationFrame(() => { try { canvas.focus?.(); } catch { /* ignore */ } });
}
