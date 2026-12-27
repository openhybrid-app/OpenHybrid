// @ts-check
// =============================================================================
// IMPORTED ACTIVITY DETAIL — adaptive Studio rendering for FIT recordings
//
// Reuses the shared interactive chart (timestamp x-values, gaps, lap markers,
// average reference line, scrubbing, keyboard, data table, fullscreen). All
// rendering is local and escaped; raw GPS/serial/notes never enter share cards.
// =============================================================================
import { interactiveChartHTML } from '../analytics/charts/interactive-chart.js';
import { formatPace, formatPaceValue, displayPaceSeconds } from '../analytics/utils.js';
import { formatDurationLong } from '../strength/duration.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';
import { formatRunDistance } from '../workout/run-units.js';
import { formatActivityDuration } from './recordings.js';
import {
  activityTypeDefinition, activityTypeLabel, normalizeActivityType, activitySubtypeLabel,
} from './classification.js';
import { buildActivityContributionModel } from './accounting.js';
import { renderActivityContributionHTML } from './contribution-view.js';
import { icon } from '../ui/icons.js';
import { buildActivityPhysiologyModel, formatPhysiologyNumber, formatComfortableDuration } from './activity-physiology.js';
import { buildSessionMuscles } from '../home/session-muscles.js';
import { muscleHeatmapHTML } from '../home/body-heatmap.js';
import { volumeExplanationHTML } from '../workout/volume-explanation.js';
import {
  cadenceUnitForActivity, displayCadenceValue, needsLegacyCadenceNormalisation,
} from './cadence.js';
import {
  ROUTE_OVERLAY_LABELS, buildActivityRouteModel, formatOverlayValue, routeOutlineSVG,
  routeOverlayScale,
} from '../map/route-model.js';
import {
  canRequestMapTiles, normalizeMapPrefs, readMapPrefs,
} from '../map/map-preferences.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

const KM_TO_MI = 0.621371;

export function formatStatDuration(seconds) {
  if (seconds == null || !Number.isFinite(Number(seconds)) || Number(seconds) < 0) return '';
  return formatActivityDuration(Number(seconds));
}

function formatMetersDistance(meters, unit) {
  if (meters == null || !Number.isFinite(Number(meters))) return '';
  return formatRunDistance(Number(meters) / 1000, unit);
}

function formatSpeed(mps, unit) {
  if (mps == null || !Number.isFinite(Number(mps))) return '';
  const value = unit === 'mi' ? Number(mps) * 2.236936 : Number(mps) * 3.6;
  return `${value.toFixed(1)} ${unit === 'mi' ? 'mph' : 'km/h'}`;
}

function formatPaceSeconds(secPerKm, unit) {
  if (secPerKm == null || !Number.isFinite(Number(secPerKm)) || Number(secPerKm) <= 0) return '';
  return formatPace(Number(secPerKm), unit);
}

function formatElevation(delta) {
  if (delta == null || !Number.isFinite(Number(delta))) return '';
  const rounded = Math.round(Number(delta));
  return `${rounded > 0 ? '+' : ''}${rounded} m`;
}

function formatNumber(value, digits = 1) {
  if (value == null || !Number.isFinite(Number(value))) return '';
  const factor = 10 ** digits;
  return String(Math.round(Number(value) * factor) / factor);
}

export function formatLocalClock(ms, offsetMinutes = null, { seconds = false } = {}) {
  if (ms == null || !Number.isFinite(Number(ms))) return '';
  if (offsetMinutes != null && Number.isFinite(Number(offsetMinutes))) {
    const shifted = new Date(Number(ms) + Number(offsetMinutes) * 60000);
    const hh = String(shifted.getUTCHours()).padStart(2, '0');
    const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
    const ss = String(shifted.getUTCSeconds()).padStart(2, '0');
    return seconds ? `${hh}:${mm}:${ss}` : `${hh}:${mm}`;
  }
  const d = new Date(Number(ms));
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return seconds ? `${hh}:${mm}:${ss}` : `${hh}:${mm}`;
}

/** Compact elapsed clock used for chart axes and markers. */
export function formatElapsedShort(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function activityOriginLabel(activity, recording) {
  if (recording?.attachmentKind === 'standalone') return 'FIT recording';
  if (recording?.attachmentKind === 'legacy') return 'FIT recording · enriched imported activity';
  if (recording?.attachmentKind === 'supplementary') return 'FIT recording · attached to workout';
  return activity?.source === 'fit' || activity?.origin === 'imported' ? 'FIT recording' : 'Activity';
}

function typeIconName(type) {
  const def = activityTypeDefinition(type);
  return def.icon || 'activity';
}

function buildRouteOutline(coords, maxPoints = 360) {
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const valid = coords.filter((point) => Array.isArray(point) && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])));
  if (valid.length < 2) return null;
  const step = Math.max(1, Math.ceil(valid.length / maxPoints));
  const sampled = [];
  for (let i = 0; i < valid.length; i += step) sampled.push([Number(valid[i][0]), Number(valid[i][1])]);
  const last = valid[valid.length - 1];
  if (sampled[sampled.length - 1][0] !== Number(last[0]) || sampled[sampled.length - 1][1] !== Number(last[1])) {
    sampled.push([Number(last[0]), Number(last[1])]);
  }
  const lats = sampled.map((p) => p[0]);
  const lngs = sampled.map((p) => p[1]);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const width = 320, height = 150, pad = 16;
  const lngSpan = maxLng - minLng;
  const latSpan = maxLat - minLat;
  const scale = Math.min((width - pad * 2) / (lngSpan || 1), (height - pad * 2) / (latSpan || 1));
  const drawW = (lngSpan || 1) * scale;
  const drawH = (latSpan || 1) * scale;
  const offsetX = (width - drawW) / 2;
  const offsetY = (height - drawH) / 2;
  const points = sampled.map(([lat, lng]) => {
    const x = offsetX + (lng - minLng) * scale;
    const y = offsetY + (maxLat - lat) * scale;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return { points: points.join(' '), pointCount: sampled.length, rawPointCount: valid.length };
}

function chartFieldMeta(def, recording, stream) {
  const samples = stream?.samples || [];
  const has = (key) => samples.some((sample) => sample?.[key] != null && Number.isFinite(Number(sample[key])));
  const hasPositive = (key) => samples.some((sample) => sample?.[key] != null && Number.isFinite(Number(sample[key])) && Number(sample[key]) > 0);
  const fields = [];
  if (hasPositive('hr')) fields.push({ field: 'hr', label: 'Heart rate', short: 'HR' });
  const paceEligible = def.kind === 'run' && hasPositive('speedMps');
  if (paceEligible) fields.push({ field: 'pace', label: 'Pace', short: 'Pace' });
  else if (hasPositive('speedMps')) fields.push({ field: 'speed', label: 'Speed', short: 'Speed' });
  if (has('altitudeM')) fields.push({ field: 'altitude', label: 'Elevation', short: 'Elevation' });
  // Zero-only power/cadence fields (e.g. a motocross bike with no power
  // meter) are not meaningful charts; hide them rather than plotting flat 0.
  if (hasPositive('powerW')) fields.push({ field: 'power', label: 'Power', short: 'Power' });
  if (hasPositive('cadence')) fields.push({ field: 'cadence', label: 'Cadence', short: 'Cadence' });
  if (has('temperatureC')) fields.push({ field: 'temperature', label: 'Temperature', short: 'Temp' });
  return fields;
}

const TE_LABELS = new Set(['Aerobic TE', 'Anaerobic TE']);
const CONDITIONING_TYPES = new Set(['hiit', 'functional', 'cardio', 'circuit', 'cross_training', 'elliptical']);

function primaryMetricPriority(layoutType, def, hasPower) {
  if (def.kind === 'strength') return ['Duration', 'Recorded sets', 'Avg HR', 'Calories', 'Max HR'];
  if (def.motorized) return ['Duration', 'Recorded distance', 'Avg HR', 'Calories', 'Max HR', 'Avg speed'];
  if (def.kind === 'run') return ['Duration', 'Distance', 'Avg pace', 'Avg HR', 'Max HR', 'Calories'];
  if (layoutType === 'multisport') return ['Duration', 'Distance', 'Avg HR', 'Calories', 'Max HR'];
  if (['mobility', 'yoga', 'pilates'].includes(layoutType)) return ['Duration', 'Avg HR', 'Calories', 'Max HR'];
  if (def.conditioning || CONDITIONING_TYPES.has(layoutType)) {
    return ['Duration', 'Calories', 'Avg HR', 'Max HR'];
  }
  if (['cycling', 'indoor_cycling', 'mountain_biking', 'rowing', 'elliptical'].includes(layoutType)) {
    return hasPower
      ? ['Duration', 'Distance', 'Avg speed', 'Avg power', 'Avg HR', 'Calories']
      : ['Duration', 'Distance', 'Avg speed', 'Avg HR', 'Calories', 'Max HR'];
  }
  if (layoutType === 'swimming') return ['Duration', 'Distance', 'Avg pace', 'Avg HR', 'Calories'];
  return ['Duration', 'Distance', 'Avg pace', 'Avg speed', 'Avg HR', 'Calories', 'Max HR'];
}

function highIntensityMinutes(recording) {
  const zones = recording?.hrZones && Array.isArray(recording.hrZones.zones) ? recording.hrZones.zones : null;
  if (!zones || !zones.length) return null;
  let total = 0;
  let high = 0;
  for (const zone of zones) {
    const seconds = Math.max(0, Number(zone?.seconds) || 0);
    const number = Number(zone?.zone) || Number(String(zone?.label || '').replace(/[^0-9]/g, '')) || 0;
    total += seconds;
    if (number >= 4) high += seconds;
  }
  return total > 0 ? high / 60 : null;
}

function buildTeScales(recording) {
  const scales = [];
  const add = (key, label, raw) => {
    if (raw == null || !Number.isFinite(Number(raw))) return;
    const value = Math.max(0, Math.min(5, Number(raw)));
    scales.push({
      key, label, value,
      display: formatNumber(value, 1),
      pct: Math.round((value / 5) * 1000) / 10,
    });
  };
  add('aerobic', 'Aerobic TE', recording?.aerobicTrainingEffect);
  add('anaerobic', 'Anaerobic TE', recording?.anaerobicTrainingEffect);
  return scales;
}

function pickMetrics(tiles, layoutType, def) {
  const hasPower = tiles.some((tile) => tile.label === 'Avg power');
  const byLabel = new Map(tiles.map((tile) => [tile.label, tile]));
  const primary = [];
  const used = new Set();
  const take = (label) => {
    if (primary.length >= 4 || used.has(label)) return;
    const tile = byLabel.get(label);
    if (!tile) return;
    primary.push(tile);
    used.add(label);
  };
  for (const label of primaryMetricPriority(layoutType, def, hasPower)) take(label);
  // Sparse recordings: fill remaining primary slots only from genuinely
  // meaningful live metrics, never from elapsed/paused/cadence secondary data.
  for (const label of ['Duration', 'Distance', 'Avg pace', 'Avg speed', 'Avg HR', 'Calories', 'Max HR', 'Recorded sets', 'Recorded distance', 'Moving time']) {
    if (primary.length >= 4) break;
    take(label);
  }
  const additional = tiles.filter((tile) => !used.has(tile.label) && !TE_LABELS.has(tile.label));
  return { primary, additional };
}

/**
 * Assemble the adaptive activity detail model from persisted summary + stream.
 * Pure and DOM-free so every metric, chart field and privacy rule is testable.
 */
export function buildActivityDetailModel(state, activity, recording, stream, options = {}) {
  if (!activity || !recording) return null;
  const type = normalizeActivityType(activity.activityType || recording.activityType || 'other');
  const def = activityTypeDefinition(type);
  const recordingType = normalizeActivityType(recording.activityType || type);
  const recordingDef = activityTypeDefinition(recordingType);
  const attached = !!recording.attachmentKind && recording.attachmentKind !== 'standalone';
  // An F45/HIIT/conditioning recording attached to a logged strength workout
  // keeps the History row's strength classification, but its sensor detail is
  // still presented with the conditioning hierarchy (HR first).
  const layoutType = attached && recordingDef.conditioning && !def.conditioning ? recordingType : type;
  const layoutDef = activityTypeDefinition(layoutType);
  const isMotorized = def.motorized || layoutDef.motorized;
  const isRunLayout = layoutDef.kind === 'run';
  const unit = state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
  const weightUnit = state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const tiles = [];
  const add = (label, value, hint = '') => {
    if (value == null || value === '') return;
    tiles.push({ label, value: String(value), hint });
  };
  const durationSec = recording.durationSec ?? recording.elapsedSec ?? null;
  add('Duration', formatStatDuration(durationSec));
  if (recording.movingSec != null && recording.movingSec > 0 && recording.movingSec !== durationSec) add('Moving time', formatStatDuration(recording.movingSec));
  if (recording.elapsedSec != null && recording.elapsedSec > 0 && durationSec != null && Math.abs(recording.elapsedSec - durationSec) >= 2) add('Elapsed time', formatStatDuration(recording.elapsedSec));
  if (recording.pausedSec != null && recording.pausedSec >= 1) add('Paused', formatStatDuration(recording.pausedSec), stream?.pauses?.length ? `${stream.pauses.length} pause${stream.pauses.length === 1 ? '' : 's'}` : '');
  if (recording.distanceM != null && recording.distanceM > 0) {
    add(isMotorized ? 'Recorded distance' : 'Distance', formatMetersDistance(recording.distanceM, unit), isMotorized ? 'Motorised · not human-powered' : '');
  }
  if (isRunLayout && recording.avgPaceSecPerKm != null) add('Avg pace', formatPaceSeconds(recording.avgPaceSecPerKm, unit));
  if (!isRunLayout && recording.avgSpeedMps != null && recording.avgSpeedMps > 0) add('Avg speed', formatSpeed(recording.avgSpeedMps, unit));
  if (!isRunLayout && recording.maxSpeedMps != null && recording.maxSpeedMps > 0) add('Max speed', formatSpeed(recording.maxSpeedMps, unit));
  if (recording.avgHR != null) add('Avg HR', `${Math.round(recording.avgHR)} bpm`);
  if (recording.maxHR != null) add('Max HR', `${Math.round(recording.maxHR)} bpm`);
  if (recording.calories != null) add('Calories', `${Math.round(recording.calories)} kcal`);
  if (recording.aerobicTrainingEffect != null) add('Aerobic TE', formatNumber(recording.aerobicTrainingEffect, 1), 'Training effect');
  if (recording.anaerobicTrainingEffect != null) add('Anaerobic TE', formatNumber(recording.anaerobicTrainingEffect, 1), 'Training effect');
  if (recording.primaryBenefit) add('Primary benefit', String(recording.primaryBenefit));
  const hiMinutes = highIntensityMinutes(recording);
  if (hiMinutes != null) add('High-intensity (Z4–5)', `${formatNumber(hiMinutes, 1)} min`, 'From HR zone data');
  const sessionRpe = recording.sessionRpe ?? recording.rpe;
  if (sessionRpe != null && Number.isFinite(Number(sessionRpe)) && Number(sessionRpe) > 0) {
    add('Session RPE', formatNumber(sessionRpe, 1), 'Athlete-rated effort');
  }
  if (recording.trainingLoad != null) add('Training load', formatNumber(recording.trainingLoad, 0), 'Provider estimate');
  if (recording.trainingStressScore != null) add('Training stress', formatNumber(recording.trainingStressScore, 0));
  if (recording.recoveryTimeMin != null) {
    const mins = Number(recording.recoveryTimeMin);
    add('Recovery time', mins >= 60 ? `${Math.floor(mins / 60)} hr ${Math.round(mins % 60)} min` : `${Math.round(mins)} min`);
  }
  if (recording.vo2Max != null) add('VO₂ max', formatNumber(recording.vo2Max, 1));
  if (recording.performanceCondition != null) add('Performance', `${Number(recording.performanceCondition) > 0 ? '+' : ''}${formatNumber(recording.performanceCondition, 0)}`);
  if (recording.respirationAvg != null) add('Respiration', `${formatNumber(recording.respirationAvg, 1)} /min`);
  const cadenceUnit = cadenceUnitForActivity(type);
  const legacyCadenceNormalise = needsLegacyCadenceNormalisation(recording, type);
  const cadenceValue = (value) => displayCadenceValue(value, type, { legacyNormalise: legacyCadenceNormalise });
  if (recording.avgCadence != null) {
    const avg = cadenceValue(recording.avgCadence);
    add('Avg cadence', `${formatNumber(avg, 0)}${cadenceUnit ? ` ${cadenceUnit}` : ''}`);
  }
  if (recording.maxCadence != null && recording.maxCadence !== recording.avgCadence) {
    const max = cadenceValue(recording.maxCadence);
    add('Max cadence', `${formatNumber(max, 0)}${cadenceUnit ? ` ${cadenceUnit}` : ''}`);
  }
  if (recording.avgPowerW != null) add('Avg power', `${Math.round(recording.avgPowerW)} W`);
  if (recording.maxPowerW != null) add('Max power', `${Math.round(recording.maxPowerW)} W`);
  if (recording.normalizedPowerW != null) add('Normalized power', `${Math.round(recording.normalizedPowerW)} W`);
  if (recording.totalAscentM != null) add('Elevation gain', formatElevation(recording.totalAscentM));
  if (recording.totalDescentM != null) add('Elevation loss', formatElevation(recording.totalDescentM));
  if (recording.minAltitudeM != null && recording.maxAltitudeM != null) add('Altitude range', `${Math.round(recording.minAltitudeM)}–${Math.round(recording.maxAltitudeM)} m`);
  else if (recording.maxAltitudeM != null) add('Max altitude', `${Math.round(recording.maxAltitudeM)} m`);
  if (recording.avgTemperatureC != null) add('Avg temperature', `${formatNumber(recording.avgTemperatureC, 1)} °C`);
  if (recording.minTemperatureC != null && recording.maxTemperatureC != null) add('Temperature range', `${Math.round(recording.minTemperatureC)}–${Math.round(recording.maxTemperatureC)} °C`);
  if (recording.lapCount > 0) add('Laps', String(recording.lapCount));
  if (recording.recordedSetCount > 0) add('Recorded sets', String(recording.recordedSetCount));
  if (recording.sessionCount > 1) add('Sessions', String(recording.sessionCount));

  // Running mechanics (only shown when supplied by the FIT file).
  const formTiles = [];
  const addForm = (label, value) => { if (value != null && value !== '') formTiles.push({ label, value: String(value) }); };
  if (recording.avgVerticalOscillationMm != null) addForm('Vertical oscillation', `${formatNumber(recording.avgVerticalOscillationMm, 1)} mm`);
  if (recording.avgStanceTimeMs != null) addForm('Ground contact', `${formatNumber(recording.avgStanceTimeMs, 0)} ms`);
  if (recording.avgStanceTimePercent != null) addForm('Stance %', `${formatNumber(recording.avgStanceTimePercent, 1)}%`);
  if (recording.avgStepLengthMm != null) addForm('Stride length', `${Math.round(recording.avgStepLengthMm)} mm`);
  if (recording.leftRightBalance != null) addForm('Left / right balance', `${formatNumber(recording.leftRightBalance, 1)}%`);

  const laps = Array.isArray(stream?.laps) ? stream.laps : [];
  const sets = Array.isArray(stream?.sets) ? stream.sets : [];
  const sessions = Array.isArray(stream?.sessions) && stream.sessions.length ? stream.sessions : (Array.isArray(recording.sessions) ? recording.sessions : []);
  const workoutSteps = Array.isArray(stream?.workoutSteps) ? stream.workoutSteps : [];
  const developerFields = Array.isArray(stream?.developerFields) ? stream.developerFields : [];
  const route = buildRouteOutline(stream?.routeCoordinates);
  const chartFields = chartFieldMeta(layoutDef, recording, stream);
  const startClock = formatLocalClock(recording.startTs, recording.timeZoneOffsetMinutes);
  const { primary: primaryRaw, additional: additionalTiles } = pickMetrics(tiles, layoutType, layoutDef);
  const teScales = buildTeScales(recording);

  // Linked OpenHybrid workout info for attached recordings (never replaced).
  let linkedWorkout = null;
  const physiology = buildActivityPhysiologyModel(state, activity, recording, stream);
  const week = state?.weeks?.[activity.week];
  // For an authoritative linked strength workout the sensor recording is a
  // physiology layer, not a source of 'recorded sets'. Keep that contradictory
  // FIT-only tile out of its physiology summary.
  const primaryMetrics = physiology.attached && physiology.isStrength
    ? primaryRaw.filter((tile) => tile.label !== 'Recorded sets')
    : primaryRaw;
  const muscleExposure = physiology.attached && physiology.isStrength
    ? buildSessionMuscles(week?.lifts?.[activity.day] || {})
    : null;
  if (week && recording.attachmentKind !== 'standalone') {
    const logNotes = isRunLayout
      ? String(activity.run?.notes || '').trim()
      : String(week.notes?.[activity.day] || '').trim();
    linkedWorkout = {
      exercises: Array.isArray(activity.exercises) ? activity.exercises : [],
      workingSets: activity.workingSets || 0,
      totalReps: activity.totalReps || 0,
      volume: activity.volume || 0,
      avgRir: physiology.strength?.avgRir ?? null,
      durationSec: physiology.strength?.durationSec ?? null,
      startTs: physiology.strength?.startTs ?? null,
      finishedAt: physiology.strength?.finishedAt ?? null,
      run: activity.run || null,
      notes: logNotes,
    };
  }

  const detail = {
    activityId: activity.id,
    title: activity.title || recording.originalTitle || recording.title || activityTypeLabel(type),
    baseTitle: activity.baseTitle || '',
    mapPrefs: readMapPrefs(state),
    routeCoordinates: Array.isArray(stream?.routeCoordinates) ? stream.routeCoordinates : [],
    activityType: type,
    activitySubtype: recording.activitySubtype || activity.activitySubtype || null,
    activitySubtypeLabel: activitySubtypeLabel(recording.activitySubtype || activity.activitySubtype || ''),
    notes: String(recording.notes || activity.notes || '').trim(),
    contribution: buildActivityContributionModel(state, activity),
    typeLabel: activityTypeLabel(type),
    typeShortLabel: def.shortLabel || activityTypeLabel(type),
    typeIcon: typeIconName(type),
    layoutType,
    layoutTypeLabel: activityTypeLabel(layoutType),
    layoutTypeIcon: typeIconName(layoutType),
    rowClass: def.kind,
    activityClass: layoutDef.kind,
    motorized: isMotorized,
    conditioning: layoutDef.conditioning || def.conditioning,
    dateISO: activity.localDate || recording.localDate || '',
    startClock,
    originLabel: activityOriginLabel(activity, recording),
    deviceLabel: recording.device?.model || recording.device?.productName || '',
    unit,
    weightUnit,
    durationSec,
    tiles,
    primaryMetrics,
    additionalTiles,
    teScales,
    formTiles,
    hrZones: recording.hrZones || stream?.hrZones || null,
    hrSummary: { avg: recording.avgHR, max: recording.maxHR, min: recording.minHR },
    laps,
    sets,
    sessions,
    workoutSteps,
    developerFields,
    route,
    chartFields,
    cadenceUnit,
    legacyCadenceNormalise,
    samples: Array.isArray(stream?.samples) ? stream.samples : [],
    streamAvailable: !!stream,
    streamSummary: recording.streamSummary || null,
    warnings: Array.isArray(recording.warnings) ? recording.warnings : [],
    provenance: recording.provenance || {},
    pauses: Array.isArray(stream?.pauses) ? stream.pauses : [],
    startTs: recording.startTs,
    timeZoneOffsetMinutes: recording.timeZoneOffsetMinutes,
    durationFormat: formatStatDuration,
    linkedWorkout,
    muscleExposure,
    physiology,
    recording,
    linkedNote: isMotorized
      ? 'Motorised activity — distance and speed are recorded for this activity and are not counted as human-powered running or cycling.'
      : recording.attachmentKind === 'supplementary' || recording.attachmentKind === 'legacy'
        ? 'Sensor data is attached to your logged workout without adding a second History row.'
        : '',
    _chartCache: new Map(),
  };
  // Compute the interactive route model after the detail object exists so it
  // consumes the same timestamped samples without a second parsing path.
  const routeMap = buildActivityRouteModel(detail);
  return { ...detail, routeMap };
}

function tileHTML(tile) {
  return `<div class="actd-tile"><span class="actd-tile__label">${esc(tile.label)}</span><strong class="actd-tile__value">${esc(tile.value)}</strong>${tile.hint ? `<span class="actd-tile__hint">${esc(tile.hint)}</span>` : ''}</div>`;
}

function tilesHTML(tiles, extraClass = '') {
  if (!tiles?.length) return '';
  return `<div class="actd-tiles ${extraClass}">${tiles.map(tileHTML).join('')}</div>`;
}

function primaryMetricsHTML(metrics) {
  if (!metrics?.length) return '';
  const cells = metrics.map((metric) => `<div class="actd-primary-cell">
      <span class="actd-primary-label">${esc(metric.label)}</span>
      <strong class="actd-primary-value">${esc(metric.value)}</strong>
      ${metric.hint ? `<span class="actd-primary-hint">${esc(metric.hint)}</span>` : ''}
    </div>`).join('');
  return `<div class="actd-primary actd-primary--${Math.min(4, metrics.length)}" role="group" aria-label="Key metrics">${cells}</div>`;
}

function teScalesHTML(scales) {
  if (!scales?.length) return '';
  const rows = scales.map((scale) => `<div class="actd-te-row" data-te="${esc(scale.key)}">
      <div class="actd-te-head">
        <span class="actd-te-label">${esc(scale.label)}</span>
        <span class="actd-te-reading"><strong class="actd-te-value">${esc(scale.display)}</strong><span class="actd-te-max">/ 5</span></span>
      </div>
      <div class="actd-te-scale" role="img" aria-label="${esc(`${scale.label} ${scale.display} out of 5`)}">
        <span class="actd-te-fill" style="width:${scale.pct.toFixed(1)}%"></span>
      </div>
      <div class="actd-te-bounds" aria-hidden="true"><span>0</span><span>5</span></div>
    </div>`).join('');
  return `<section class="actd-section actd-te" aria-labelledby="actdTeTitle">
    <div class="actd-section-head"><h3 id="actdTeTitle">Training effect</h3><span class="actd-section-meta">0–5 scale</span></div>
    <div class="actd-te-grid">${rows}</div>
  </section>`;
}

function additionalStatsHTML(tiles) {
  if (!tiles?.length) return '';
  return `<details class="actd-fold actd-more-stats">
    <summary>Additional statistics (${tiles.length})</summary>
    ${tilesHTML(tiles, 'actd-tiles--more')}
  </details>`;
}

function hrZonesHTML(zones) {
  if (!zones || !Array.isArray(zones.zones) || !zones.zones.length) return '';
  const valid = zones.zones.filter((zone) => zone && Number.isFinite(Number(zone.seconds)));
  if (!valid.length) return '';
  const total = valid.reduce((sum, zone) => sum + Number(zone.seconds), 0);
  if (!(total > 0)) return '';
  const bar = valid.map((zone, index) => {
    const pct = Math.max(0, Math.min(100, Number(zone.pct) || (Number(zone.seconds) / total) * 100));
    return `<span class="actd-zone-seg actd-zone-seg--${Math.min(5, index + 1)}" style="width:${pct.toFixed(2)}%" title="${esc(`Zone ${zone.zone}: ${formatStatDuration(zone.seconds)}`)}"></span>`;
  }).join('');
  const rows = valid.map((zone, index) => {
    const range = zone.minBpm != null && zone.maxBpm != null
      ? `${Math.round(zone.minBpm)}–${Math.round(zone.maxBpm)} bpm`
      : zone.maxBpm != null ? `≤ ${Math.round(zone.maxBpm)} bpm` : zone.minBpm != null ? `≥ ${Math.round(zone.minBpm)} bpm` : '';
    const pct = Math.round((Number(zone.pct) || (Number(zone.seconds) / total) * 100) * 10) / 10;
    return `<div class="actd-zone-row">
      <span class="actd-zone-chip actd-zone-chip--${Math.min(5, index + 1)}">Z${esc(zone.zone)}</span>
      <span class="actd-zone-range">${esc(range)}</span>
      <span class="actd-zone-time">${esc(formatStatDuration(zone.seconds))}</span>
      <span class="actd-zone-pct">${esc(`${pct}%`)}</span>
    </div>`;
  }).join('');
  return `<section class="actd-section" aria-labelledby="actdZonesTitle">
    <div class="actd-section-head"><h3 id="actdZonesTitle">Heart-rate zones</h3><span class="actd-section-meta">${esc(zones.source === 'fit-session' ? 'From FIT session' : zones.source === 'fit-zone-boundaries' ? 'From recorded zone boundaries' : zones.source === 'fit-time-in-zone' ? 'From FIT time-in-zone' : 'From FIT')}</span></div>
    <div class="actd-zone-bar" role="img" aria-label="${esc(valid.map((zone) => `Zone ${zone.zone}: ${formatStatDuration(zone.seconds)}`).join(', '))}">${bar}</div>
    <div class="actd-zone-rows">${rows}</div>
  </section>`;
}

function lapsHTML(model) {
  if (!model.laps.length) return '';
  const { unit, activityClass, motorized } = model;
  const intervalLike = model.activityType === 'hiit' || model.laps.some((lap) => lap.repetitionNum != null);
  const title = intervalLike ? 'Intervals & laps' : (activityClass === 'run' ? 'Laps & splits' : 'Laps');
  const hasDistance = model.laps.some((lap) => lap.distanceM != null && lap.distanceM > 0);
  const hasHR = model.laps.some((lap) => lap.avgHR != null);
  const hasPower = model.laps.some((lap) => lap.avgPowerW != null);
  const hasCadence = model.laps.some((lap) => lap.avgCadence != null);
  const hasReps = model.laps.some((lap) => lap.totalReps != null);
  const hasRep = model.laps.some((lap) => lap.repetitionNum != null);
  const columns = ['Lap', 'Time', hasDistance ? 'Distance' : '', activityClass === 'run' ? 'Pace' : 'Speed', hasHR ? 'Avg HR' : '', hasHR ? 'Max HR' : '', hasPower ? 'Power' : '', hasCadence ? `Cadence${model.cadenceUnit ? ` (${model.cadenceUnit})` : ''}` : '', hasReps ? 'Reps' : ''];
  // Remove empty conditional columns from every row explicitly.
  const activeIndexes = columns.map((label, index) => ({ label, index })).filter((entry) => entry.label);
  const header = activeIndexes.map((entry) => `<th scope="col">${esc(entry.label)}</th>`).join('');
  const bodyRows = model.laps.slice(0, 80).map((lap, index) => {
    const duration = lap.durationSec ?? lap.elapsedSec;
    const pace = activityClass === 'run' && !motorized && duration > 0 && lap.distanceM > 0
      ? formatPaceSeconds((Number(duration) / (Number(lap.distanceM) / 1000)), unit) : '';
    const speed = lap.avgSpeedMps != null && lap.avgSpeedMps > 0 && activityClass !== 'run' ? formatSpeed(lap.avgSpeedMps, unit) : '';
    const cells = [
      `${hasRep && lap.repetitionNum != null ? `Rep ${Math.round(lap.repetitionNum)} · ` : ''}${index + 1}`,
      formatStatDuration(duration),
      hasDistance ? (lap.distanceM != null ? formatMetersDistance(lap.distanceM, unit) : '—') : '',
      pace || speed,
      hasHR ? (lap.avgHR != null ? `${Math.round(lap.avgHR)} bpm` : '—') : '',
      hasHR ? (lap.maxHR != null ? `${Math.round(lap.maxHR)} bpm` : '—') : '',
      hasPower ? (lap.avgPowerW != null ? `${Math.round(lap.avgPowerW)} W` : '—') : '',
      hasCadence ? (lap.avgCadence != null
        ? `${Math.round(displayCadenceValue(lap.avgCadence, model.activityType, { legacyNormalise: model.legacyCadenceNormalise === true && lap.avgCadenceRaw == null }) || 0)}`
        : '—') : '',
      hasReps ? (lap.totalReps != null ? `${Math.round(lap.totalReps)}` : '—') : '',
    ];
    return `<tr>${activeIndexes.map((entry) => `<td>${esc(cells[entry.index])}</td>`).join('')}</tr>`;
  }).join('');
  const more = model.laps.length > 80 ? `<p class="actd-note">Showing the first 80 of ${model.laps.length} laps.</p>` : '';
  return `<section class="actd-section" aria-labelledby="actdLapsTitle">
    <div class="actd-section-head"><h3 id="actdLapsTitle">${esc(title)}</h3><span class="actd-section-meta">${model.laps.length} lap${model.laps.length === 1 ? '' : 's'}</span></div>
    <div class="actd-table-wrap"><table class="actd-table">
      <thead><tr>${header}</tr></thead><tbody>${bodyRows}</tbody>
    </table></div>${more}
  </section>`;
}

function setsHTML(model) {
  const active = model.sets.filter((set) => set && (set.setType !== 'rest' || set.repetitions > 0 || set.weightKg > 0));
  // Never render a contradictory "0 active sets" section for a recording with
  // no set messages (including authoritative OpenHybrid strength workouts).
  if (!active.length) return '';
  // Garmin category/category_subtype values are raw numeric codes in real FIT
  // files; they are never user-facing. Omit the Type column when every shown
  // set is active instead of repeating a redundant "Active" label.
  const showsType = active.some((set) => set.setType !== active[0]?.setType);
  const header = `<tr><th scope="col">#</th><th scope="col">Reps</th><th scope="col">Weight</th><th scope="col">Duration</th>${showsType ? '<th scope="col">Type</th>' : ''}</tr>`;
  const bodyRows = active.slice(0, 120).map((set, index) => {
    const weight = set.weightKg != null && set.weightKg > 0
      ? `${Math.round((fromCanonicalWeight(set.weightKg, model.weightUnit) || 0) * 10) / 10} ${model.weightUnit}`
      : '—';
    const typeCell = showsType
      ? `<td>${esc(set.setType === 'rest' ? 'Rest' : set.setType === 'active' ? 'Active' : '—')}</td>`
      : '';
    return `<tr>
      <td>${esc(index + 1)}</td>
      <td>${esc(set.repetitions != null ? set.repetitions : '—')}</td>
      <td>${esc(weight)}</td>
      <td>${esc(set.durationSec != null ? formatStatDuration(set.durationSec) : '—')}</td>
      ${typeCell}
    </tr>`;
  }).join('');
  return `<section class="actd-section actd-recorded-sets" aria-labelledby="actdSetsTitle">
    <div class="actd-section-head"><h3 id="actdSetsTitle">Recorded sets</h3><span class="actd-section-meta">${active.length} recorded set${active.length === 1 ? '' : 's'}</span></div>
    <div class="actd-table-wrap"><table class="actd-table"><thead>${header}</thead><tbody>${bodyRows}</tbody></table></div>
  </section>`;
}

function unassignedRecordingHTML(model) {
  const match = model.physiology?.recordedSetMatch;
  if (!match) return '';
  const unassigned = Array.isArray(match.unassignedActiveSets) ? match.unassignedActiveSets : [];
  const rests = Array.isArray(match.restIntervals) ? match.restIntervals : [];
  if (!unassigned.length && !rests.length) return '';
  const parts = [];
  if (unassigned.length) {
    const rows = unassigned.slice(0, 80).map((set, index) => {
      const duration = set.durationSec != null && set.durationSec > 0 ? formatStatDuration(set.durationSec) : '—';
      const reps = set.repetitions != null ? String(set.repetitions) : '—';
      const weight = set.weightKg != null && set.weightKg > 0
        ? `${Math.round((fromCanonicalWeight(set.weightKg, model.weightUnit) || 0) * 10) / 10} ${model.weightUnit}`
        : '—';
      return `<tr><td>Garmin set ${index + 1}</td><td>${esc(duration)}</td><td>${esc(reps)}</td><td>${esc(weight)}</td></tr>`;
    }).join('');
    parts.push(`<div class="actd-unassigned-sets"><h4>Unassigned Garmin sets</h4><p class="actd-note">These watch-recorded sets could not be confidently matched to a logged OpenHybrid set. They are shown separately; your logged sets, totals and records are unchanged.</p><div class="actd-table-wrap"><table class="actd-table"><thead><tr><th scope="col">Recording</th><th scope="col">Duration</th><th scope="col">Reps</th><th scope="col">Weight</th></tr></thead><tbody>${rows}</tbody></table></div></div>`);
  }
  if (rests.length) {
    const rows = rests.slice(0, 80).map((rest, index) => `<li><span>Rest ${index + 1}</span><strong>${esc(formatStatDuration(rest.durationSec))}</strong></li>`).join('');
    parts.push(`<div class="actd-rest-intervals"><h4>Garmin rest intervals</h4><p class="actd-note">Watch-recorded rest time between active sets. These are not logged sets and are not used as set-completion gaps.</p><ul class="actd-rest-list">${rows}</ul></div>`);
  }
  const bits = [];
  if (unassigned.length) bits.push(`${unassigned.length} unassigned set${unassigned.length === 1 ? '' : 's'}`);
  if (rests.length) bits.push(`${rests.length} rest interval${rests.length === 1 ? '' : 's'}`);
  return `<div class="actd-unassigned-recording"><h4>Garmin recording data${bits.length ? ` · ${esc(bits.join(' · '))}` : ''}</h4>${parts.join('')}</div>`;
}

function formHTML(model) {
  if (!model.formTiles.length) return '';
  return `<section class="actd-section" aria-labelledby="actdFormTitle">
    <div class="actd-section-head"><h3 id="actdFormTitle">Running form</h3><span class="actd-section-meta">Measured by the watch</span></div>
    ${tilesHTML(model.formTiles)}
  </section>`;
}

function sessionsHTML(model) {
  if (model.sessions.length <= 1) return '';
  const hasDistance = model.sessions.some((session) => session.distanceM > 0);
  const rows = model.sessions.map((session, index) => {
    const label = String(session.sport || 'session').replace(/_/g, ' ');
    const sub = session.subSport ? ` · ${String(session.subSport).replace(/_/g, ' ')}` : '';
    return `<tr>
      <td>${esc(index + 1)}</td>
      <td>${esc(label + sub)}</td>
      <td>${esc(formatStatDuration(session.durationSec ?? session.elapsedSec))}</td>
      ${hasDistance ? `<td>${esc(session.distanceM > 0 ? formatMetersDistance(session.distanceM, model.unit) : '—')}</td>` : ''}
      <td>${esc(session.avgHR != null ? `${Math.round(session.avgHR)} bpm` : '—')}</td>
    </tr>`;
  }).join('');
  return `<section class="actd-section" aria-labelledby="actdSessionsTitle">
    <div class="actd-section-head"><h3 id="actdSessionsTitle">Multisport sessions</h3><span class="actd-section-meta">${model.sessions.length} legs</span></div>
    <div class="actd-table-wrap"><table class="actd-table">
      <thead><tr><th scope="col">#</th><th scope="col">Sport</th><th scope="col">Time</th>${hasDistance ? '<th scope="col">Distance</th>' : ''}<th scope="col">Avg HR</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </section>`;
}

function workoutStepsHTML(model) {
  if (!model.workoutSteps.length) return '';
  const rows = model.workoutSteps.slice(0, 60).map((step, index) => {
    const duration = step.durationValue != null && Number(step.durationValue) > 0
      ? formatStatDuration(Number(step.durationValue)) : '—';
    const intensityMap = { 0: 'Active', 1: 'Moderate', 2: 'Hard', 3: 'Very hard', 4: 'Maximum' };
    const intensity = step.intensity == null ? '—' : (intensityMap[step.intensity] || String(step.intensity));
    return `<tr><td>${esc(index + 1)}</td><td>${esc(step.name || `Step ${index + 1}`)}</td><td>${esc(duration)}</td><td>${esc(intensity)}</td></tr>`;
  }).join('');
  return `<details class="actd-fold"><summary>Workout steps (${model.workoutSteps.length})</summary>
    <div class="actd-table-wrap"><table class="actd-table"><thead><tr><th scope="col">#</th><th scope="col">Step</th><th scope="col">Time</th><th scope="col">Intensity</th></tr></thead><tbody>${rows}</tbody></table></div>
  </details>`;
}

function developerFieldsHTML(model) {
  if (!model.developerFields.length) return '';
  const rows = model.developerFields.slice(0, 40).map((field) => `<li><strong title="${esc(field.fieldName)}">${esc(String(field.fieldName).replace(/_/g, ' '))}</strong>${field.units ? ` · ${esc(field.units)}` : ''}</li>`).join('');
  return `<details class="actd-fold"><summary>Developer fields (${model.developerFields.length})</summary>
    <ul class="actd-list">${rows}</ul>
    <p class="actd-note">Vendor fields are stored exactly as supplied; OpenHybrid only interprets the ones listed in its FIT field matrix.</p>
  </details>`;
}

function linkedPerformanceHTML(model) {
  const p = model.physiology;
  if (!p?.attached) return '';
  const strength = p.strength;
  if (!strength) return '';
  const strengthTiles = [];
  if (strength.exercises.length) strengthTiles.push({ label: 'Exercises', value: String(strength.exercises.length) });
  if (strength.workingSets) strengthTiles.push({ label: 'Working sets', value: String(strength.workingSets) });
  if (strength.volume > 0) strengthTiles.push({ label: 'Volume', value: `${Math.round(fromCanonicalWeight(strength.volume, model.weightUnit) || 0).toLocaleString()} ${model.weightUnit}` });
  if (strength.avgRir != null) strengthTiles.push({ label: 'Avg RIR', value: formatPhysiologyNumber(strength.avgRir, 1) });
  if (strength.durationSec > 0) strengthTiles.push({ label: 'Logged time', value: formatComfortableDuration(strength.durationSec) });
  if (!strengthTiles.length) return '';
  return `<section class="actd-section actd-linked-performance" aria-labelledby="actdLinkedPerfTitle">
    <div class="actd-section-head"><h3 id="actdLinkedPerfTitle">Strength performance</h3><span class="actd-section-meta">OpenHybrid logged</span></div>
    ${tilesHTML(strengthTiles)}
  </section>`;
}

function physiologySummaryHTML(model) {
  const p = model.physiology;
  if (!p?.attached || !p.isStrength) return '';
  const rec = p.recordingSummary;
  if (!rec || !model.primaryMetrics?.length) return '';
  const meta = [rec.sourceLabel, rec.deviceLabel].filter(Boolean).join(' · ');
  return `<section class="actd-section actd-physiology-summary" aria-labelledby="actdPhysiologyTitle">
    <div class="actd-section-head"><h3 id="actdPhysiologyTitle">Physiology summary</h3><span class="actd-section-meta">${esc(meta)}</span></div>
    ${primaryMetricsHTML(model.primaryMetrics)}
  </section>`;
}

function setBadge(row) {
  const code = String(row?.setTypeCode || '');
  if (code === 'W' || code === 'D' || code === 'F') return code;
  return row?.setNumber != null ? String(row.setNumber) : '—';
}

function setBadgeLabel(row) {
  const code = String(row?.setTypeCode || '');
  if (code === 'W') return 'Warm-up set';
  if (code === 'D') return 'Drop set';
  if (code === 'F') return 'AMRAP set';
  return `Working set ${row?.setNumber ?? ''}`.trim();
}

function activityVolumeExplanationHTML(model) {
  const strength = model?.physiology?.strength;
  if (!strength) return '';
  const rows = (Array.isArray(strength.volumeRows) && strength.volumeRows.length
    ? strength.volumeRows
    : (Array.isArray(strength.exerciseBreakdown) ? strength.exerciseBreakdown : []));
  if (!rows.length) return '';
  const report = {
    unit: model.weightUnit || 'kg',
    rows: rows.map((group) => ({
      liftName: group.exercise,
      workingSets: Number(group.workingSets) || 0,
      partialSets: Number(group.partialSets) || 0,
      warmupSets: Number(group.warmupSets) || 0,
      structuredSets: Number(group.structuredSets) || 0,
      structuredSegments: Number(group.structuredSegments) || 0,
      workingVolumeKg: Number(group.volume) || 0,
      partialVolumeKg: Number(group.partialVolume) || 0,
      warmupVolumeKg: Number(group.warmupVolume) || 0,
      totalReps: Number(group.reps) || 0,
    })),
    totals: {
      workingSets: Number(strength.workingSets) || 0,
      partialSets: Number(strength.partialSets) || 0,
      warmupSets: Number(strength.warmupSets) || 0,
      structuredWorkingSets: Number(strength.structuredSets) || 0,
      workingVolumeKg: Number(strength.volume) || 0,
      partialVolumeKg: Number(strength.partialVolume) || 0,
      warmupVolumeKg: Number(strength.warmupVolume) || 0,
    },
    totalReps: Number(strength.totalReps) || 0,
    hasWork: (Number(strength.workingSets) || 0) > 0 || (Number(strength.partialSets) || 0) > 0,
  };
  if (!report.hasWork) return '';
  return `<details class="actd-fold actd-volume-explanation" data-volume-explanation>
    <summary>How working volume is calculated</summary>
    <div class="actd-volume-explanation__body">${volumeExplanationHTML(report, { interactive: false })}</div>
  </details>`;
}

function completedStrengthHTML(model) {
  const p = model.physiology;
  const strength = p?.strength;
  if (!p?.attached || !p?.isStrength || !strength) return '';
  const groups = Array.isArray(strength.exerciseBreakdown) ? strength.exerciseBreakdown : [];
  if (!groups.length) return '';
  const allRows = groups.flatMap((group) => (group.sets || []).map((row) => ({ row, exercise: group.exercise })));
  const showBpm = (p.setMarkers?.length || 0) > 0 && p.timeline?.hasHrSamples === true;
  const showTime = allRows.some(({ row }) => row.recordedDurationSec != null);
  const tolerance = p.hrProximityToleranceSec ?? 90;
  const exerciseHTML = groups.map((group) => {
    const sets = Array.isArray(group.sets) ? group.sets : [];
    const volume = group.volume > 0
      ? `${Math.round(fromCanonicalWeight(group.volume, model.weightUnit) || 0).toLocaleString()} ${model.weightUnit}`
      : '';
    const meta = [
      group.structuredSets > 0
        ? `${group.workingSets} working-set ${group.workingSets === 1 ? 'equivalent' : 'equivalents'} · ${group.structuredSets} structured (${group.structuredSegments || group.structuredSets} segments)`
        : `${group.workingSets} working ${group.workingSets === 1 ? 'set' : 'sets'}`,
      group.partialSets ? `${group.partialSets} partial side${group.partialSets === 1 ? '' : 's'} not counted` : '',
      group.warmupSets ? `${group.warmupSets} warm-up${group.warmupSets === 1 ? '' : 's'}` : '',
      volume,
    ].filter(Boolean).join(' · ');
    const headings = [
      '<th scope="col">Set</th>',
      '<th scope="col">Weight</th>',
      '<th scope="col">Reps</th>',
      '<th scope="col">RIR</th>',
      showTime ? '<th scope="col">Time</th>' : '',
      showBpm ? '<th scope="col" aria-label="Heart rate in beats per minute"><span aria-hidden="true">♥</span> BPM</th>' : '',
    ].filter(Boolean).join('');
    const body = sets.map((row) => {
      const badge = setBadge(row);
      const rir = row.rir != null && Number.isFinite(Number(row.rir))
        ? formatPhysiologyNumber(row.rir, 1) : '—';
      const time = row.recordedDurationSec != null ? formatStatDuration(row.recordedDurationSec) : '—';
      const bpm = row.nearbyHR
        ? String(Math.round(row.nearbyHR.bpm ?? row.nearbyHR.value))
        : '—';
      return `<tr class="${row.kind === 'warmup' ? 'is-warmup' : ''}">
        <td data-label="Set"><span class="actd-set-badge" aria-label="${esc(setBadgeLabel(row))}">${esc(badge)}</span></td>
        <td data-label="Weight">${esc(row.weightText || '—')}</td>
        <td data-label="Reps">${esc(row.targetText || '—')}</td>
        <td data-label="RIR">${esc(rir)}</td>
        ${showTime ? `<td data-label="Time">${esc(time)}</td>` : ''}
        ${showBpm ? `<td data-label="♥ BPM">${esc(bpm)}</td>` : ''}
      </tr>`;
    }).join('');
    return `<div class="actd-exercise">
      <div class="actd-exercise__head"><h4>${esc(group.exercise)}</h4><span>${esc(meta)}</span></div>
      <div class="actd-set-table-wrap"><table class="actd-set-table">
        <thead><tr>${headings}</tr></thead><tbody>${body}</tbody>
      </table></div>
    </div>`;
  }).join('');

  const detailRows = allRows.map(({ row, exercise }) => {
    const badge = setBadge(row);
    const completed = row.timestamp != null
      ? formatLocalClock(row.timestamp, model.timeZoneOffsetMinutes, { seconds: true })
      : '—';
    const time = row.recordedDurationSec != null ? formatStatDuration(row.recordedDurationSec) : '—';
    const hr = row.nearbyHR
      ? `${Math.round(row.nearbyHR.bpm ?? row.nearbyHR.value)} bpm`
      : '—';
    const offset = row.nearbyHR
      ? `${Number(row.nearbyHR.offsetSec) > 0 ? '+' : ''}${formatPhysiologyNumber(row.nearbyHR.offsetSec ?? 0, 0)} s`
      : '—';
    const evidence = row.recordedDurationEvidence;
    const source = evidence?.method === 'timestamp'
      ? 'Garmin recording · timestamp, order, reps and load'
      : evidence?.method === 'sequence'
        ? 'Garmin recording · order and load'
        : '—';
    const limitation = showTime && row.recordedDurationSec == null
      ? 'No confident set association; no watch duration is shown.'
      : '';
    return `<li><strong>${esc(`${exercise} · ${badge}`)}</strong>
      <span>${esc(setBadgeLabel(row))} · ${esc(row.typeLabel || 'Working')} · ${esc(row.loadDetail || '—')}</span>
      <span>Completed ${esc(completed)} · Garmin duration ${esc(time)} · Heart rate ${esc(hr)} · Sample ${esc(offset)}</span>
      <span>Source: ${esc(source)}</span>${limitation ? `<small>${esc(limitation)}</small>` : ''}</li>`;
  }).join('');
  const bpmNote = showBpm
    ? `<p class="actd-note actd-bpm-note"><strong>♥ BPM</strong> is the available recorded heart-rate sample nearest set completion within ±${tolerance} s sampling tolerance. It is not a set average or peak; absent samples show —.</p>`
    : '';
  const note = model.linkedWorkout?.notes
    ? `<p class="actd-note actd-workout-note"><strong>Workout note</strong> · ${esc(model.linkedWorkout.notes)}</p>`
    : '';
  const details = `<details class="actd-fold actd-set-info"><summary>Set details &amp; measurements</summary>
    ${bpmNote}
    <ul class="actd-set-detail-list">${detailRows}</ul>
    ${note}${unassignedRecordingHTML(model)}
  </details>`;
  return `<section class="actd-section actd-completed-strength" aria-labelledby="actdCompletedTitle">
    <div class="actd-section-head"><h3 id="actdCompletedTitle">Completed exercises</h3></div>
    <div class="actd-exercise-list">${exerciseHTML}</div>
    ${activityVolumeExplanationHTML(model)}
    ${details}
  </section>`;
}

function muscleExposureHTML(model) {
  const map = model.muscleExposure;
  if (!map?.hasData) return '';
  const max = Math.max(...map.muscles.map((muscle) => Number(muscle.credit) || 0), 1);
  const bars = map.muscles.slice(0, 8).map((muscle) => `<div class="rc-muscle">
      <span class="rc-muscle__lbl">${esc(String(muscle.label).replace(/_/g, ' '))}</span>
      <span class="rc-muscle__track" aria-hidden="true"><span class="rc-muscle__bar" style="width:${Math.round(((Number(muscle.credit) || 0) / max) * 100)}%"></span></span>
      <span class="rc-muscle__v">${esc(Number.isInteger(muscle.credit) ? muscle.credit : muscle.credit.toFixed(1))}</span>
    </div>`).join('');
  const mapMarkup = muscleHeatmapHTML(map, { label: 'Muscles worked', caption: "Relative share of this session's working-set credit" });
  return `<section class="actd-section actd-muscle-exposure" aria-labelledby="actdMusclesTitle">
    <div class="actd-section-head"><h3 id="actdMusclesTitle">Muscle exposure</h3><span class="actd-section-meta">Weighted working sets</span></div>
    <div class="rc-muscles actd-muscle-bars">${bars}</div>
    ${mapMarkup ? `<details class="actd-fold actd-muscle-map"><summary>Muscle map</summary>${mapMarkup}</details>` : ''}
  </section>`;
}

function physiologyDetailsHTML(model) {
  const p = model.physiology;
  if (!p?.attached || !p.isStrength) return '';
  const bits = [];
  if (p.timeline?.missingSetTimestamps) {
    bits.push('<p class="actd-note actd-timeline-note">Set timing was not captured for this workout, so the timeline uses the recording’s genuine samples only — no exercise boundaries are invented.</p>');
  } else if (p.setMarkers?.length) {
    bits.push(`<p class="actd-note actd-timeline-note">${esc(p.timeline.note)}</p>`);
  }
  if (p.hrNearSets?.length) {
    const rows = p.hrNearSets.map((row) => `<tr><td>${esc(row.exercise)}</td><td>${esc(row.matchedSets)}</td><td>${esc(`${row.avgHR} bpm`)}</td><td>${esc(`${row.highestNearbyHR ?? row.maxHR} bpm`)}</td></tr>`).join('');
    bits.push(`<details class="actd-fold"><summary>Heart rate near logged sets</summary><p class="actd-note">${esc(p.hrNearSetsNote)}</p><div class="actd-table-wrap"><table class="actd-table"><thead><tr><th scope="col">Exercise</th><th scope="col">Matched sets</th><th scope="col">Avg nearby HR</th><th scope="col">Highest nearby sample</th></tr></thead><tbody>${rows}</tbody></table></div></details>`);
  }
  const derivedTiles = [];
  if (p.betweenSetGaps) {
    derivedTiles.push({ label: 'Set-completion gap · median', value: formatComfortableDuration(p.betweenSetGaps.medianSec), hint: `${formatComfortableDuration(p.betweenSetGaps.minSec)}–${formatComfortableDuration(p.betweenSetGaps.maxSec)}` });
  }
  if (p.sessionDensity) derivedTiles.push({ label: 'Session density', value: p.sessionDensityLabel, hint: 'Working sets per hour of logged strength time' });
  if (derivedTiles.length) {
    bits.push(`<details class="actd-fold"><summary>Session physiology details</summary><p class="actd-note">${esc(p.betweenSetGapsNote)}</p>${tilesHTML(derivedTiles)}<p class="actd-note">Heart rate is supporting physiology evidence only; it is never used as a proxy for muscle growth, mechanical tension or strength training quality.</p></details>`);
  }
  if (p.setMarkers?.length) {
    const rows = p.setMarkers.map((marker) => `<li><strong>${esc(formatElapsedShort(marker.elapsedSec))}</strong> · ${esc(marker.label)} <span class="actd-note">· completed ${esc(formatLocalClock(marker.timestamp, model.timeZoneOffsetMinutes))}</span></li>`).join('');
    bits.push(`<details class="actd-fold"><summary>Logged set timestamps (${p.setMarkers.length})</summary><ul class="actd-list">${rows}</ul><p class="actd-note">Captured completion times only; OpenHybrid does not invent set start times or rest intervals for existing history.</p></details>`);
  }
  return bits.join('');
}

function linkedWorkoutHTML(model) {
  const linked = model.linkedWorkout;
  if (!linked) return '';
  const parts = [];
  if (linked.exercises?.length) parts.push(`<p class="actd-note"><strong>Logged exercises:</strong> ${esc(linked.exercises.join(', '))}</p>`);
  const performanceCovered = !!model.physiology?.attached && model.physiology?.isStrength;
  if (linked.workingSets && !performanceCovered) {
    parts.push(`<p class="actd-note"><strong>Working sets:</strong> ${esc(linked.workingSets)}${linked.volume ? ` · ${esc(Math.round(fromCanonicalWeight(linked.volume, model.weightUnit) || 0).toLocaleString())} ${esc(model.weightUnit)}` : ''}${linked.avgRir != null ? ` · Avg RIR ${esc(formatPhysiologyNumber(linked.avgRir, 1))}` : ''}</p>`);
  }
  if (linked.run && (linked.run.dist || linked.run.time)) parts.push(`<p class="actd-note"><strong>Logged run:</strong> ${esc([linked.run.dist ? `${linked.run.dist} km` : '', linked.run.time || ''].filter(Boolean).join(' · '))}</p>`);
  if (linked.notes) parts.push(`<p class="actd-note"><strong>Workout note:</strong> ${esc(linked.notes)}</p>`);
  return `<section class="actd-section" aria-labelledby="actdLinkedTitle">
    <div class="actd-section-head"><h3 id="actdLinkedTitle">OpenHybrid workout</h3></div>
    ${model.linkedNote ? `<p class="actd-note">${esc(model.linkedNote)}</p>` : ''}
    ${parts.join('')}
    ${physiologyDetailsHTML(model)}
  </section>`;
}

function routeLegendHTML(model, prefs) {
  if (prefs.overlay === 'standard' || !model.overlays.includes(prefs.overlay)) return '';
  const scale = routeOverlayScale(model, prefs.overlay);
  if (!scale.domain) return '';
  const minLabel = formatOverlayValue(prefs.overlay, scale.domain[0], model.unit);
  const maxLabel = formatOverlayValue(prefs.overlay, scale.domain[1], model.unit);
  return `<div class="actd-map-legend__head"><strong>${esc(scale.label)}</strong><span>${esc(minLabel)} → ${esc(maxLabel)}</span></div>
    <div class="actd-map-legend__scale" role="img" aria-label="${esc(`${scale.label} colour scale from ${minLabel} to ${maxLabel}`)}">
      ${scale.stops.map((stop) => `<span class="actd-map-legend__stop" style="background:${esc(stop.color)}" title="${esc(formatOverlayValue(prefs.overlay, stop.value, model.unit))}"></span>`).join('')}
    </div>
    <div class="actd-map-legend__labels"><span>${esc(minLabel)}</span><span>${esc(maxLabel)}</span></div>`;
}

function routeHTML(model) {
  const map = model.routeMap;
  if (!map?.hasRoute) return '';
  const prefs = normalizeMapPrefs(model.mapPrefs);
  const mode = prefs.mode;
  const interactiveReady = canRequestMapTiles(prefs);
  const overlayControl = prefs.overlay !== 'standard' && map.overlays.includes(prefs.overlay) ? prefs.overlay : 'standard';
  const outline = routeOutlineSVG(map, { overlay: overlayControl });
  const distanceText = map.distanceM > 0
    ? formatRunDistance(map.distanceM / 1000, map.unit)
    : '';
  const meta = [
    `${map.pointCount} GPS point${map.pointCount === 1 ? '' : 's'}`,
    distanceText,
    map.gapBreaks > 0 ? `${map.gapBreaks} break${map.gapBreaks === 1 ? '' : 's'}` : '',
    map.skippedPointCount > 0 ? `${map.skippedPointCount} outlier${map.skippedPointCount === 1 ? '' : 's'} skipped` : '',
  ].filter(Boolean).join(' · ');
  const modeButton = (value, label) => `<button type="button" class="actd-map-mode${mode === value ? ' is-active' : ''}" data-action="map-mode" data-map-mode="${value}" aria-pressed="${mode === value}">${esc(label)}</button>`;
  const overlayButtons = map.overlays.map((overlay) => `<button type="button" class="actd-map-overlay${overlay === overlayControl ? ' is-active' : ''}" data-map-overlay="${overlay}" aria-pressed="${overlay === overlayControl}">${esc(ROUTE_OVERLAY_LABELS[overlay] || overlay)}</button>`).join('');
  const hasOverlays = map.overlays.length > 1;
  const lapButtons = map.laps.length
    ? `<div class="actd-map-laps" data-route-lap-controls role="group" aria-label="Highlight a lap on the map"${interactiveReady ? '' : ' hidden'}>
        <span class="actd-map-laps__label">Laps</span>
        ${map.laps.slice(0, 24).map((lap) => `<button type="button" class="actd-map-lap" data-route-lap="${lap.index}" aria-pressed="false" aria-label="Highlight lap ${lap.lapNumber || lap.index + 1} on the map">Lap ${lap.lapNumber || lap.index + 1}</button>`).join('')}
      </div>`
    : '';
  const hiddenNotice = mode === 'hidden'
    ? `<p class="actd-route-hidden" data-route-hidden-note>Route hidden on this device. GPS points and map stay private until you choose Route only or Interactive map.</p>`
    : '';
  const fallback = outline || '<p class="actd-note">Only one valid GPS point was recorded — shown as a point, with no route line invented.</p>';
  return `<section class="actd-section actd-route-section" data-route-section data-route-mode="${esc(mode)}" aria-labelledby="actdRouteTitle">
    <div class="actd-section-head">
      <h3 id="actdRouteTitle">Route</h3>
      <span class="actd-section-meta">${esc(meta)}</span>
    </div>
    <div class="actd-map-controls">
      <div class="actd-map-modes" role="group" aria-label="Map display mode">
        ${modeButton('route', 'Route only')}
        ${modeButton('interactive', 'Interactive map')}
        ${modeButton('hidden', 'Hidden')}
      </div>
      <div class="actd-map-overlays" data-route-overlay-controls role="group" aria-label="Route colouring"${hasOverlays && mode !== 'hidden' ? '' : ' hidden'}>${overlayButtons}</div>
    </div>
    <p class="actd-route-consent-note" data-route-consent-note${mode === 'interactive' && !prefs.tileConsent ? '' : ' hidden'}>Route only is active. Interactive map tiles load from OpenStreetMap only after you allow them once.</p>
    <div class="actd-route-map-wrap" data-route-map-wrap aria-expanded="false">
      <div class="actd-route-map-stage" data-route-map-stage>
        <div class="actd-route-fallback" data-route-fallback${mode === 'hidden' ? ' hidden' : ''}>${mode === 'hidden' ? '' : fallback}</div>
        <div class="actd-route-leaflet" data-route-leaflet hidden></div>
      </div>
      <div class="actd-route-map-tools" data-route-map-tools role="group" aria-label="Map controls"${mode === 'interactive' ? '' : ' hidden'}>
        <button type="button" class="actd-map-tool" data-action="enable-map-tiles"${mode === 'interactive' && !prefs.tileConsent ? '' : ' hidden'}>Enable map tiles</button>
        <button type="button" class="actd-map-tool" data-action="route-map-reset"${interactiveReady ? '' : ' hidden'}>Reset view</button>
        <button type="button" class="actd-map-tool" data-action="route-map-expand" aria-expanded="false" aria-label="Expand map to full screen"${interactiveReady ? '' : ' hidden'}>Full screen</button>
      </div>
      <div class="actd-map-legend" data-route-legend${overlayControl !== 'standard' && mode !== 'hidden' ? '' : ' hidden'}>${overlayControl !== 'standard' && mode !== 'hidden' ? routeLegendHTML(map, { ...prefs, overlay: overlayControl }) : ''}</div>
      ${lapButtons}
      <p class="actd-route-map-status" data-route-map-status role="status" aria-live="polite" hidden></p>
    </div>
    ${hiddenNotice}
    <p class="actd-note">Shown only on this device. Route shapes are excluded from shared images unless you explicitly include them, and start/finish locations are never labelled. Interactive map tiles are optional and only requested after explicit consent; your GPS track and workout data are never sent to the tile provider.</p>
  </section>`;
}

function activityNotesHTML(model) {
  if (!model.notes) return '';
  return `<section class="actd-section actd-notes" aria-labelledby="actdNotesTitle">
    <div class="actd-section-head"><h3 id="actdNotesTitle">Notes</h3></div>
    <p class="actd-note">${esc(model.notes)}</p>
  </section>`;
}

function detailWarningsHTML(model) {
  if (!model.warnings.length) return '';
  return `<div class="actd-warnings" role="note">
    <strong>Recording notes</strong>
    <ul>${model.warnings.slice(0, 6).map((warning) => `<li>${esc(warning)}</li>`).join('')}</ul>
  </div>`;
}

function recordingDetailsHTML(model) {
  const rec = model.recording;
  const facts = [];
  facts.push(['Source', 'FIT file (processed locally)']);
  if (model.deviceLabel) facts.push(['Device', model.deviceLabel]);
  if (rec.device?.softwareVersion != null) facts.push(['Software', `v${rec.device.softwareVersion}`]);
  if (rec.streamSummary?.sampleCount != null) facts.push(['Samples', String(rec.streamSummary.sampleCount)]);
  if (rec.streamSummary?.duplicateTimestampsMerged) facts.push(['Merged samples', String(rec.streamSummary.duplicateTimestampsMerged)]);
  if (rec.streamSummary?.droppedSamples) facts.push(['Skipped samples', String(rec.streamSummary.droppedSamples)]);
  if (rec.streamSummary?.sampleLimitReached) facts.push(['Sample limit', 'Reached']);
  if (rec.streamSummary?.smartRecordingSuspected) facts.push(['Recording mode', 'Smart / irregular timestamps detected']);
  if (model.pauses.length) facts.push(['Pauses', String(model.pauses.length)]);
  const provenanceEntries = Object.entries(model.provenance || {}).filter(([, source]) => source);
  const provenanceHTML = provenanceEntries.length
    ? `<p class="actd-note"><strong>Value provenance:</strong> ${esc(provenanceEntries.map(([key, source]) => `${key.replace(/([A-Z])/g, ' $1').toLowerCase()} ${source === 'fit-session' ? 'from FIT session' : source === 'fit-records' ? 'derived from records' : source}`).join(' · '))}</p>`
    : '';
  const linkedGarmin = !!(model.physiology?.attached && rec.provider?.provider === 'garmin');
  const managementHTML = linkedGarmin
    ? `<div class="actd-recording-actions"><button type="button" class="cs-quiet" data-action="unlink-garmin-recording">Unlink Garmin recording…</button></div>`
    : '';
  return `<details class="actd-fold actd-recording-info"><summary>Recording information</summary>
    <dl class="actd-facts">${facts.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
    ${provenanceHTML}
    <p class="actd-note">FIT files stay on this device. Device serial numbers, file names and raw parser dumps are never stored in appState or included on share cards.</p>
    ${managementHTML}
  </details>`;
}

/* ── timestamp chart series ─────────────────────────────────────────────── */

function median(values) {
  if (!values.length) return 1;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] || 1;
}

function fieldAccessor(field, model, unit) {
  switch (field) {
    case 'hr': return {
      label: 'Heart rate', unit: 'bpm', allowNegative: false,
      get: (s) => (s.hr != null && Number.isFinite(Number(s.hr)) ? Number(s.hr) : null),
      format: (v) => `${Math.round(v)} bpm`,
      yFormat: (v) => `${Math.round(v)}`,
      reference: model.hrSummary?.avg != null ? { value: Number(model.hrSummary.avg), label: `avg ${Math.round(model.hrSummary.avg)}` } : null,
    };
    case 'pace': return {
      label: 'Pace', unit, allowNegative: false,
      get: (s) => (s.speedMps > 0.4 ? 1000 / Number(s.speedMps) : null),
      format: (v) => formatPace(v, unit),
      yFormat: (v) => formatPaceValue(v, unit),
      reference: null,
    };
    case 'speed': return {
      label: 'Speed', unit: unit === 'mi' ? 'mph' : 'km/h', allowNegative: false,
      get: (s) => (s.speedMps != null && Number.isFinite(Number(s.speedMps)) ? Number(s.speedMps) : null),
      format: (v) => formatSpeed(v, unit),
      yFormat: (v) => formatSpeed(v, unit).replace(/ (km\/h|mph)$/, ''),
      reference: null,
    };
    case 'altitude': return {
      label: 'Elevation', unit: 'm', allowNegative: true,
      get: (s) => (s.altitudeM != null && Number.isFinite(Number(s.altitudeM)) ? Number(s.altitudeM) : null),
      format: (v) => `${Math.round(v)} m`,
      yFormat: (v) => `${Math.round(v)}`,
      reference: null,
    };
    case 'power': return {
      label: 'Power', unit: 'W', allowNegative: false,
      get: (s) => (s.powerW != null && Number.isFinite(Number(s.powerW)) ? Number(s.powerW) : null),
      format: (v) => `${Math.round(v)} W`,
      yFormat: (v) => `${Math.round(v)}`,
      reference: model.recording?.avgPowerW != null ? { value: Number(model.recording.avgPowerW), label: `avg ${Math.round(model.recording.avgPowerW)} W` } : null,
    };
    case 'cadence': {
      const unit = model.cadenceUnit || cadenceUnitForActivity(model.activityType);
      const cadenceRef = model.recording?.avgCadence != null
        ? displayCadenceValue(model.recording.avgCadence, model.activityType, {
          legacyNormalise: model.legacyCadenceNormalise === true,
        })
        : null;
      return {
        label: 'Cadence', unit, allowNegative: false,
        get: (s) => {
          if (s.cadence == null || !Number.isFinite(Number(s.cadence))) return null;
          // Newly imported raw values are already normalised (source cadence kept
          // on the sample); legacy FIT streams without the marker are converted
          // for display only, leaving stored source data untouched.
          if (s.sourceCadence != null || model.legacyCadenceNormalise !== true) return Number(s.cadence);
          return displayCadenceValue(s.cadence, model.activityType, { legacyNormalise: true });
        },
        format: (v) => `${Math.round(v)}${unit ? ` ${unit}` : ''}`,
        yFormat: (v) => `${Math.round(v)}`,
        reference: cadenceRef != null ? { value: cadenceRef, label: `avg ${Math.round(cadenceRef)}${unit ? ` ${unit}` : ''}` } : null,
      };
    }
    case 'temperature': return {
      label: 'Temperature', unit: '°C', allowNegative: true,
      get: (s) => (s.temperatureC != null && Number.isFinite(Number(s.temperatureC)) ? Number(s.temperatureC) : null),
      format: (v) => `${Math.round(Number(v) * 10) / 10} °C`,
      yFormat: (v) => `${Math.round(v)}°`,
      reference: model.recording?.avgTemperatureC != null ? { value: Number(model.recording.avgTemperatureC), label: `avg ${Math.round(model.recording.avgTemperatureC)}°` } : null,
    };
    default: return null;
  }
}

/**
 * Build chart-ready x/value points for one timestamped field. Preserves gaps,
 * downsamples peaks/troughs for multi-hour streams, and produces a bounded list
 * of actual samples (never interpolated values) for chart + data table.
 */
export function buildTimestampChartData(model, field, maxPoints = 480) {
  const accessor = fieldAccessor(field, model, model.unit);
  if (!accessor) return null;
  const startTs = Number.isFinite(Number(model.startTs)) ? Number(model.startTs) : null;
  const raw = [];
  for (const sample of model.samples || []) {
    if (!sample || typeof sample !== 'object') continue;
    const value = accessor.get(sample);
    if (value == null || !Number.isFinite(value)) continue;
    const ts = Number(sample.timestamp);
    let x = Number.isFinite(Number(sample.elapsedSec)) ? Number(sample.elapsedSec) : (startTs != null && Number.isFinite(ts) ? (ts - startTs) / 1000 : raw.length);
    if (!Number.isFinite(x) || x < 0) continue;
    raw.push({ x, value, timestamp: ts, originalIndex: raw.length });
  }
  if (!raw.length) return null;
  raw.sort((a, b) => a.x - b.x || a.timestamp - b.timestamp);
  raw.forEach((point, index) => { point.originalIndex = index; });
  const deltas = [];
  for (let i = 1; i < raw.length; i += 1) {
    const delta = raw[i].x - raw[i - 1].x;
    if (delta > 0) deltas.push(delta);
  }
  const gapThreshold = Math.max(10, median(deltas) * 3);
  const originalGapBefore = new Array(raw.length).fill(false);
  for (let i = 1; i < raw.length; i += 1) {
    if (raw[i].x - raw[i - 1].x >= gapThreshold) originalGapBefore[i] = true;
  }
  let selected;
  if (raw.length <= maxPoints) {
    selected = raw;
  } else {
    // Peak-preserving min/max envelope: each bucket keeps the real sample with
    // the lowest and highest value (ordered by time), plus the true first/last
    // samples. Genuine gaps, pauses and peaks therefore survive downsampling.
    const buckets = Math.max(1, Math.floor(maxPoints / 2) - 1);
    const minX = raw[0].x;
    const maxX = raw[raw.length - 1].x;
    const span = Math.max(1e-9, maxX - minX);
    const byBucket = new Map();
    for (const point of raw) {
      const bucket = Math.min(buckets - 1, Math.floor(((point.x - minX) / span) * buckets));
      const entry = byBucket.get(bucket) || { min: point, max: point };
      if (point.value < entry.min.value) entry.min = point;
      if (point.value > entry.max.value) entry.max = point;
      byBucket.set(bucket, entry);
    }
    const seen = new Set();
    selected = [];
    const addPoint = (point) => {
      if (!point || seen.has(point.originalIndex)) return;
      seen.add(point.originalIndex);
      selected.push(point);
    };
    addPoint(raw[0]);
    addPoint(raw[raw.length - 1]);
    for (const bucket of [...byBucket.keys()].sort((a, b) => a - b)) {
      const entry = byBucket.get(bucket);
      const pair = [entry.min, entry.max].sort((a, b) => a.x - b.x || a.originalIndex - b.originalIndex);
      for (const point of pair) addPoint(point);
    }
    selected.sort((a, b) => a.x - b.x || a.originalIndex - b.originalIndex);
  }
  // Gap flag for a selected point when any raw gap occurs since the previous selected one.
  let gapPrefix = [0];
  for (let i = 0; i < raw.length; i += 1) gapPrefix.push(gapPrefix[i] + (originalGapBefore[i] ? 1 : 0));
  const gapBefore = new Array(selected.length).fill(false);
  for (let i = 1; i < selected.length; i += 1) {
    const from = selected[i - 1].originalIndex + 1;
    const to = selected[i].originalIndex;
    if (to >= from && gapPrefix[to + 1] - gapPrefix[from] > 0) gapBefore[i] = true;
  }
  const startClock = model.startClock || '';
  const setMarkers = Array.isArray(model.physiology?.setMarkers) ? model.physiology.setMarkers : [];
  const points = selected.map((point) => {
    const short = formatElapsedShort(point.x);
    const local = startTs != null ? formatLocalClock(startTs + point.x * 1000, model.timeZoneOffsetMinutes) : '';
    let contextText = '';
    if (setMarkers.length) {
      const pointTs = startTs != null ? startTs + point.x * 1000 : null;
      let nearest = null;
      let best = Infinity;
      const toleranceMs = (model.physiology?.hrProximityToleranceSec ?? 90) * 1000;
      for (const marker of setMarkers) {
        const ts = Number(marker?.timestamp);
        if (!Number.isFinite(ts)) continue;
        const distance = pointTs != null ? Math.abs(ts - pointTs) : Infinity;
        if (distance <= toleranceMs && distance < best) { best = distance; nearest = marker; }
      }
      if (nearest) {
        const offsetSec = pointTs != null ? Math.round((pointTs - nearest.timestamp) / 1000) : 0;
        const offsetText = offsetSec === 0 ? 'at completion' : `${offsetSec > 0 ? '+' : ''}${offsetSec} s`;
        contextText = `${nearest.label} · completed ${formatLocalClock(nearest.timestamp, model.timeZoneOffsetMinutes)} · nearby sample ${offsetText}`;
      }
    }
    return {
      x: point.x,
      value: point.value,
      label: short,
      fullLabel: local ? `${short} elapsed · ${local} local` : `${short} elapsed`,
      valueText: accessor.format(point.value),
      ...(contextText ? { contextText } : {}),
    };
  });
  return { field, accessor, points, gapBefore, rawCount: raw.length, startClock };
}

/** Build the interactive-chart config for the currently selected field. */
export function buildActivityChartConfig(model, field, maxPoints = 480) {
  const fields = model.chartFields || [];
  const chosen = fields.some((entry) => entry.field === field) ? field : (fields[0]?.field || null);
  if (!chosen) return null;
  const cacheKey = `${chosen}:${maxPoints}`;
  if (model._chartCache?.has(cacheKey)) return model._chartCache.get(cacheKey);
  const series = buildTimestampChartData(model, chosen, maxPoints);
  if (!series?.points?.length) return null;
  const meta = fields.find((entry) => entry.field === chosen);
  const { points, gapBefore, accessor } = series;
  const xValues = points.map((point) => point.x);
  const values = points.map((point) => point.value);
  const labelIndexes = [];
  if (points.length <= 1) labelIndexes.push(0);
  else {
    const count = points.length <= 4 ? points.length : 4;
    for (let i = 0; i < count; i += 1) {
      const index = Math.round((i / (count - 1)) * (points.length - 1));
      if (!labelIndexes.includes(index)) labelIndexes.push(index);
    }
  }
  const markers = [];
  if (model.laps.length && model.laps.length <= 30) {
    for (const lap of model.laps) {
      const x = lap.endElapsedSec ?? lap.startElapsedSec ?? null;
      if (x != null && Number.isFinite(Number(x)) && Number(x) >= 0) markers.push({ xValue: Number(x), kind: 'lap' });
    }
  }
  if (model.pauses.length && model.pauses.length <= 20) {
    const firstTs = points.length ? model.startTs : null;
    for (const pause of model.pauses) {
      if (pause?.startTs == null || !Number.isFinite(Number(pause.startTs))) continue;
      let x = null;
      if (Number.isFinite(Number(pause.elapsedSec))) x = Number(pause.elapsedSec);
      else if (firstTs != null) x = (Number(pause.startTs) - firstTs) / 1000;
      if (x != null && x >= 0) markers.push({ xValue: x, kind: 'pause' });
    }
  }
  if (chosen === 'hr' && Array.isArray(model.physiology?.setMarkers) && model.physiology.setMarkers.length) {
    const tolerance = model.physiology.hrProximityToleranceSec ?? 90;
    const nearestPointToX = (target) => {
      let index = null;
      let best = Infinity;
      points.forEach((point, pointIndex) => {
        const distance = Math.abs(Number(point.x) - target);
        if (distance < best) { best = distance; index = pointIndex; }
      });
      return index;
    };
    for (const marker of model.physiology.setMarkers.slice(0, 80)) {
      const x = Number(marker?.elapsedSec);
      if (!Number.isFinite(x) || x < 0) continue;
      const nearby = marker.nearbyHR || null;
      const supported = nearby && Number.isFinite(Number(nearby.bpm ?? nearby.value));
      const targetElapsed = supported && Number.isFinite(Number(nearby.elapsedSec))
        ? Number(nearby.elapsedSec)
        : x;
      const pointIndex = supported ? nearestPointToX(targetElapsed) : null;
      const offset = supported ? Number(nearby.offsetSec) || 0 : null;
      const offsetText = offset == null
        ? ''
        : Math.abs(offset) < 0.05
          ? 'at completion'
          : `${offset > 0 ? '+' : ''}${formatPhysiologyNumber(offset, 0)} s`;
      const detailLines = [
        `Load / reps: ${marker.loadText || '—'}`,
        `RIR: ${marker.rir != null ? formatPhysiologyNumber(marker.rir, 1) : 'not logged'}`,
        `Completed ${formatLocalClock(marker.timestamp, model.timeZoneOffsetMinutes)} · ${formatElapsedShort(marker.elapsedSec)} elapsed`,
        supported
          ? `Nearby HR: ${Math.round(nearby.bpm ?? nearby.value)} bpm · sample ${offsetText} completion (±${tolerance} s window)`
          : `Nearby HR: no recorded sample within ±${tolerance} s`,
      ];
      markers.push({
        xValue: x,
        kind: 'set',
        label: marker.label || 'Completed set',
        selectable: true,
        markerTitle: `${marker.exercise} · Set ${marker.setNumber}`,
        markerRailLabel: `Set ${marker.setNumber} · ${marker.exercise}`,
        railMeta: formatLocalClock(marker.timestamp, model.timeZoneOffsetMinutes),
        detailLines,
        pointIndex,
      });
    }
  }
  const reference = accessor.reference;
  const denseSeries = points.length > 24 || series.rawCount > 30;
  const config = {
    width: 360,
    height: 240,
    values,
    xValues,
    gapBefore,
    linear: true,
    zeroBaseline: false,
    allowNegative: accessor.allowNegative === true,
    points,
    xLabelIndexes: labelIndexes,
    yFormat: accessor.yFormat,
    title: `${meta?.label || accessor.label} over time`,
    subtitle: `${formatElapsedShort(points[points.length - 1]?.x || 0)} elapsed · ${series.rawCount.toLocaleString()} sample${series.rawCount === 1 ? '' : 's'}`,
    ariaLabel: `${meta?.label || accessor.label} activity chart`,
    referenceLines: reference ? [reference] : [],
    markers,
    dataColumns: ['Elapsed', meta?.label || accessor.label],
    dataRows: points.map((point) => [formatElapsedShort(point.x), point.valueText]),
    dataSummary: `Show chart data · ${points.length} point${points.length === 1 ? '' : 's'}`,
    hint: 'Tap or drag across the chart to inspect a timestamp.',
    keyboardHint: '← → arrows inspect · Home/End jump · expand for full screen.',
    chartClass: 'actd-ichart',
    metric: chosen,
    denseSeries,
    pointMarkers: denseSeries ? 'none' : 'all',
    initialIndex: points.length - 1,
  };
  model._chartCache?.set(cacheKey, config);
  return config;
}

/** Render the full adaptive activity detail body. */
export function renderActivityDetailHTML(model, options = {}) {
  if (!model) return '';
  const fields = model.chartFields || [];
  const selectedField = fields.some((entry) => entry.field === options.chartField) ? options.chartField : (fields[0]?.field || null);
  let chartHTML = '';
  if (!model.streamAvailable) {
    chartHTML = `<div class="actd-stream-missing" role="status"><strong>Saved sensor data unavailable</strong><p>The recording summary is shown above, but its detailed sample stream is not on this device. It may not have been included in a restore.</p></div>`;
  } else if (!fields.length) {
    chartHTML = '<p class="actd-note">No numeric sensor fields were present in this recording.</p>';
  } else {
    const config = buildActivityChartConfig(model, selectedField);
    const tabs = fields.length > 1
      ? `<div class="actd-chart-tabs" role="group" aria-label="Chart metric">${fields.map((entry) => `<button type="button" class="actd-chart-tab${entry.field === selectedField ? ' is-active' : ''}" data-action="set-activity-chart" data-chart-field="${esc(entry.field)}" aria-pressed="${entry.field === selectedField}">${esc(entry.short || entry.label)}</button>`).join('')}</div>`
      : '';
    chartHTML = `${tabs}
      <div class="actd-chart" data-activity-chart>${config ? interactiveChartHTML(config) : '<p class="actd-note">This field has no recorded values.</p>'}</div>`;
  }
  const linkedStrength = !!(model.physiology?.attached && model.physiology?.isStrength && model.activityClass === 'strength');
  const sections = {
    linkedPerformance: linkedPerformanceHTML(model),
    physiologySummary: physiologySummaryHTML(model),
    completedExercises: completedStrengthHTML(model),
    muscleExposure: muscleExposureHTML(model),
    physiologyExtra: physiologyDetailsHTML(model),
    chart: `<section class="actd-section actd-chart-section" aria-labelledby="actdChartsTitle">
      <h3 class="sr-only" id="actdChartsTitle">Activity timeline</h3>
      ${chartHTML}
    </section>`,
    warnings: detailWarningsHTML(model),
    notes: activityNotesHTML(model),
    contribution: renderActivityContributionHTML(model.contribution),
    zones: hrZonesHTML(model.hrZones),
    te: teScalesHTML(model.teScales),
    laps: lapsHTML(model),
    sets: setsHTML(model),
    linked: linkedWorkoutHTML(model),
    sessions: sessionsHTML(model),
    form: formHTML(model),
    additional: additionalStatsHTML(model.additionalTiles),
    route: routeHTML(model),
    steps: workoutStepsHTML(model),
    developer: developerFieldsHTML(model),
    recording: recordingDetailsHTML(model),
  };
  const conditioningLayout = model.conditioning || CONDITIONING_TYPES.has(model.layoutType);
  let order;
  if (linkedStrength) {
    // Title/date + compact indicator are owned by the History detail shell.
    // Authoritative OpenHybrid strength leads; sensor physiology follows, then
    // completed exercises with nearby HR, muscle exposure and recording detail.
    order = [
      'linkedPerformance', 'route', 'physiologySummary', 'chart', 'completedExercises',
      'muscleExposure', 'zones', 'te', 'laps', 'physiologyExtra', 'additional',
      'sessions', 'form', 'steps', 'warnings', 'notes', 'contribution', 'recording', 'developer',
    ];
  } else if (model.activityClass === 'strength') {
    order = ['route', 'sets', 'chart', 'linkedPerformance', 'warnings', 'notes', 'zones', 'te', 'laps', 'linked', 'sessions', 'form', 'additional', 'steps', 'contribution', 'developer', 'recording'];
  } else if (conditioningLayout) {
    order = ['route', 'chart', 'linkedPerformance', 'warnings', 'notes', 'zones', 'te', 'laps', 'additional', 'linked', 'sessions', 'form', 'steps', 'contribution', 'developer', 'recording'];
  } else if (model.activityClass === 'run') {
    order = ['route', 'chart', 'linkedPerformance', 'warnings', 'notes', 'zones', 'te', 'laps', 'form', 'linked', 'sessions', 'additional', 'steps', 'contribution', 'developer', 'recording'];
  } else {
    order = ['route', 'chart', 'linkedPerformance', 'warnings', 'notes', 'zones', 'te', 'laps', 'sessions', 'form', 'linked', 'additional', 'steps', 'contribution', 'developer', 'recording'];
  }
  const body = order.map((key) => sections[key] || '').join('');
  if (linkedStrength) return body;
  return `
    ${model.linkedNote && !model.linkedWorkout ? `<p class="actd-linked-note">${esc(model.linkedNote)}</p>` : ''}
    ${primaryMetricsHTML(model.primaryMetrics)}
    ${body}
  `;
}

export { esc as escapeActivityText };
