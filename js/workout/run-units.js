// @ts-check
// =============================================================================
// RUN DISTANCE AND PACE — unit conversion at the UI boundary.
//
// Split out of js/workout.js. Pure functions with no DOM and no app state: the
// athlete's unit setting arrives as an argument, never read from a module global.
// That is why this is the easiest seam in the file and why it goes early — it
// also makes these testable for the first time. They were private helpers, so
// nothing could reach them, and the suite had no coverage of the mile path at all.
//
// THE INVARIANT: distance is STORED canonically in km, everywhere. These convert
// only for display and back on input. A rounded display value fed back through
// `_displayDistToKm` will not return the exact original km, so never round-trip
// a stored value through the UI representation to "normalise" it.
// =============================================================================

// ── Distance-unit helpers ──────────────────────────────────────────────────────
// Distance is stored canonically in km everywhere. The cockpit run panel accepts
// and displays the user's configured unit (km|mi) and converts on the boundary.
export const KM_TO_MI = 0.621371;
export function _runDistUnit(appState) {
  return appState?.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
}
export function _kmToDisplayDist(km, unit) {
  const n = parseFloat(km);
  if (!isFinite(n)) return '';
  const v = unit === 'mi' ? n * KM_TO_MI : n;
  return String(Math.round(v * 100) / 100);
}
export function _displayDistToKm(val, unit) {
  const n = parseFloat(val);
  if (!isFinite(n)) return '';
  const km = unit === 'mi' ? n / KM_TO_MI : n;
  return String(Math.round(km * 1000) / 1000);
}

// ── Pace helpers ──────────────────────────────────────────────────────────────
// One canonical clock formatter for pace and derived run time. Always round
// the TOTAL seconds once before splitting minutes/seconds, so a remainder can
// never render as "4:60" or "5:60".
export function formatPaceClock(totalSeconds) {
  const value = Number(totalSeconds);
  if (!Number.isFinite(value) || value < 0) return '';
  const total = Math.round(value);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function parseRunClockSeconds(timeStr) {
  if (timeStr == null) return 0;
  const text = String(timeStr).trim();
  if (!text) return 0;
  const parts = text.split(':');
  if (parts.length !== 2 && parts.length !== 3) return 0;
  const nums = parts.map((part) => Number(part));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  const secs = parts.length === 3
    ? nums[0] * 3600 + nums[1] * 60 + nums[2]
    : nums[0] * 60 + nums[1];
  return Number.isFinite(secs) && secs > 0 ? secs : 0;
}

// Note: _paceFromDistTime divides time by whatever distance number it is given,
// so passing a display-unit distance yields a per-display-unit pace.
export function _paceFromDistTime(distKm, timeStr) {
  const dist = parseFloat(distKm);
  if (!dist || dist <= 0 || !Number.isFinite(dist) || !timeStr) return '';
  const secs = parseRunClockSeconds(timeStr);
  if (!secs) return '';
  return formatPaceClock(secs / dist);
}

/**
 * Human distance in the athlete's unit, two decimals — the format the recap and
 * share card both show. Display only; storage stays km.
 * @param {number|string} km
 * @param {'km'|'mi'|string} unit
 */
export function formatRunDistance(km, unit) {
  const value = unit === 'mi' ? (Number(km) || 0) * KM_TO_MI : (Number(km) || 0);
  return `${value.toFixed(2)} ${unit}`;
}

/**
 * Human pace from an already-formatted per-km pace (`"5:00"`), converted for
 * miles when asked. Display only.
 * @param {string|null|undefined} pacePerKm
 * @param {'km'|'mi'|string} unit
 */
export function formatRunPace(pacePerKm, unit) {
  if (!pacePerKm) return '';
  const match = String(pacePerKm).match(/^(\d+):(\d{2})$/);
  if (!match) return `${pacePerKm} /${unit}`;
  const secsPerKm = Number(match[1]) * 60 + Number(match[2]);
  // Round to whole seconds FIRST: rounding the remainder alone renders 5:60.
  const secs = Math.round(unit === 'mi' ? secsPerKm / KM_TO_MI : secsPerKm);
  return `${formatPaceClock(secs)} /${unit}`;
}

export function _timeFromPaceDist(paceStr, distKm) {
  const dist = parseFloat(distKm);
  if (!dist || dist <= 0 || !Number.isFinite(dist) || !paceStr) return '';
  const parts = String(paceStr).trim().replace(/\/km.*/i, '').trim().split(':');
  if (parts.length !== 2) return '';
  const minutes = Number(parts[0]); const seconds = Number(parts[1]);
  if (!Number.isFinite(minutes) || !Number.isFinite(seconds) || minutes < 0 || seconds < 0) return '';
  const secPerKm = minutes * 60 + seconds;
  if (!secPerKm) return '';
  return formatPaceClock(secPerKm * dist);
}
