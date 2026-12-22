// @ts-check
// =============================================================================
// HYBRID DAY PRESCRIPTIONS (js/programs/hybrid-plan.js)
//
// Strength lives in day.lifts/prescriptions. Running, cycling, cardio,
// HIIT/F45-style conditioning, recreational sport, motocross/enduro and
// recovery/rest use the existing free-text `day.runs` field AND may carry an
// additive, bounded `day.activity` object for practical planning:
//
//   day.activity = {
//     modality: 'run'|'cycle'|'cardio'|'hiit'|'conditioning'|'sport'|'motocross'|'recovery',
//     label?: string, durationMin?: number, distanceKm?: number,
//     intensity?: 'easy'|'moderate'|'tempo'|'threshold'|'hard'|'max',
//     effortRpeMin?: number, effortRpeMax?: number,
//     intervals?: { reps?: number, workSec?: number, workM?: number, restSec?: number },
//     notes?: string,
//   }
//
// Older plans without `activity` are unaffected. This module only normalizes,
// describes and checks planned-versus-actual cross-training without changing
// the canonical run/activity logging model or expanding Garmin ingestion.
// =============================================================================

export const ACTIVITY_MODALITIES = Object.freeze([
  { id: 'run', label: 'Running' },
  { id: 'cycle', label: 'Cycling' },
  { id: 'cardio', label: 'Cardio machine' },
  { id: 'hiit', label: 'HIIT / circuit' },
  { id: 'conditioning', label: 'Conditioning / F45-style' },
  { id: 'sport', label: 'Recreational sport' },
  { id: 'motocross', label: 'Motocross / enduro' },
  { id: 'recovery', label: 'Recovery / mobility' },
]);

export const ACTIVITY_INTENSITIES = Object.freeze([
  { id: 'easy', label: 'Easy' },
  { id: 'moderate', label: 'Moderate' },
  { id: 'tempo', label: 'Tempo' },
  { id: 'threshold', label: 'Threshold' },
  { id: 'hard', label: 'Hard' },
  { id: 'max', label: 'Max effort' },
]);

const MODALITY_IDS = new Set(ACTIVITY_MODALITIES.map((item) => item.id));
const INTENSITY_IDS = new Set(ACTIVITY_INTENSITIES.map((item) => item.id));
const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const bounded = (value, lo, hi, integer = false) => {
  if (value == null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const clamped = Math.min(hi, Math.max(lo, n));
  return integer ? Math.round(clamped) : Math.round(clamped * 100) / 100;
};

/** Normalize a day's optional structured activity; null when absent/empty. */
export function normalizeDayActivity(raw) {
  if (!isRecord(raw)) return null;
  const modality = String(raw.modality || '').trim();
  if (!MODALITY_IDS.has(modality)) return null;
  const out = { modality };
  const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 80) : '';
  if (label) out.label = label;
  const durationMin = bounded(raw.durationMin, 1, 600, true);
  if (durationMin != null) out.durationMin = durationMin;
  const distanceKm = bounded(raw.distanceKm, 0.1, 1000);
  if (distanceKm != null) out.distanceKm = distanceKm;
  const intensity = String(raw.intensity || '').trim();
  if (INTENSITY_IDS.has(intensity)) out.intensity = intensity;
  let rpeMin = bounded(raw.effortRpeMin, 1, 10);
  let rpeMax = bounded(raw.effortRpeMax, 1, 10);
  if (rpeMin != null && rpeMax != null && rpeMin > rpeMax) [rpeMin, rpeMax] = [rpeMax, rpeMin];
  if (rpeMin != null) out.effortRpeMin = rpeMin;
  if (rpeMax != null) out.effortRpeMax = rpeMax;
  if (isRecord(raw.intervals)) {
    const intervals = {};
    const reps = bounded(raw.intervals.reps, 1, 100, true);
    const workSec = bounded(raw.intervals.workSec, 1, 3600, true);
    const workM = bounded(raw.intervals.workM, 1, 100000, true);
    const restSec = bounded(raw.intervals.restSec, 0, 3600, true);
    if (reps != null) intervals.reps = reps;
    if (workSec != null) intervals.workSec = workSec;
    if (workM != null) intervals.workM = workM;
    if (restSec != null) intervals.restSec = restSec;
    if (Object.keys(intervals).length) out.intervals = intervals;
  }
  const notes = typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 240) : '';
  if (notes) out.notes = notes;
  // An activity with no planning field beyond the modality is still meaningful
  // (e.g. "Motocross"), so keep it.
  return out;
}

export function modalityLabel(modality) {
  return ACTIVITY_MODALITIES.find((item) => item.id === modality)?.label || String(modality || 'Activity');
}

export function intensityLabel(intensity) {
  return ACTIVITY_INTENSITIES.find((item) => item.id === intensity)?.label || '';
}

/** True when the structured activity is a real training/activity plan. */
export function hasPlannedActivity(day) {
  const activity = normalizeDayActivity(day?.activity);
  return !!activity;
}

/** True when the activity is optional recovery/rest rather than a session. */
export function isRecoveryActivity(activity) {
  if (activity === 'recovery') return true;
  return false;
}

function clockLabel(seconds) {
  const n = Number(seconds) || 0;
  if (n <= 0) return '';
  if (n < 60) return `${n}s`;
  const mins = Math.floor(n / 60);
  const secs = n % 60;
  return secs ? `${mins}m${String(secs).padStart(2, '0')}s` : `${mins} min`;
}

/** Human one-line prescription for a structured activity. */
export function formatDayActivity(day) {
  const activity = normalizeDayActivity(day?.activity);
  if (!activity) return '';
  const bits = [activity.label || modalityLabel(activity.modality)];
  if (activity.durationMin) bits.push(`${activity.durationMin} min`);
  if (activity.distanceKm) bits.push(`${activity.distanceKm} km`);
  if (activity.intensity) bits.push(intensityLabel(activity.intensity).toLowerCase());
  if (activity.effortRpeMin != null || activity.effortRpeMax != null) {
    const lo = activity.effortRpeMin ?? activity.effortRpeMax;
    const hi = activity.effortRpeMax ?? activity.effortRpeMin;
    bits.push(lo === hi ? `RPE ${lo}` : `RPE ${lo}–${hi}`);
  }
  const iv = activity.intervals;
  if (iv && (iv.reps || iv.workSec || iv.workM)) {
    const work = iv.workM ? `${iv.workM} m` : iv.workSec ? clockLabel(iv.workSec) : '';
    const rest = iv.restSec ? ` / ${clockLabel(iv.restSec)} rest` : '';
    bits.push(`${iv.reps || 1} × ${work || 'work'}${rest}`.trim());
  }
  return bits.filter(Boolean).join(' · ');
}

/** The planned activity text used by detail/schedule/calendar surfaces. */
export function plannedActivityText(day) {
  const structured = formatDayActivity(day);
  const text = String(day?.runs || '').trim();
  const hasText = text && !/^rest$/i.test(text) && !/^none$/i.test(text);
  if (structured && hasText && text.toLowerCase() !== structured.toLowerCase()) return `${structured} · ${text}`;
  return structured || (hasText ? text : '');
}

/** Bounded definition for plan JSON / exchange schema documentation. */
export const DAY_ACTIVITY_FIELDS = Object.freeze([
  'modality', 'label', 'durationMin', 'distanceKm', 'intensity',
  'effortRpeMin', 'effortRpeMax', 'intervals', 'notes',
]);
