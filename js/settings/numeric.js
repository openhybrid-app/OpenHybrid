// @ts-check
// =============================================================================
// SETTINGS NUMERIC INPUT HELPERS (js/settings/numeric.js)
//
// Pure parsing/formatting for direct keyboard entry so the UI never relies on
// steppers and never writes an invalid/empty draft as zero. Display values are
// parsed in the athlete's chosen unit, then converted once to the canonical
// stored value (centimetres for height, kilograms for weights). Historical
// measurements are never rewritten by a unit switch.
// =============================================================================

const DECIMAL_PATTERN = /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/;
const THOUSANDS_PATTERN = /^[+-]?\d{1,3}(?:,\d{3})+$/;

/**
 * Convert display inches to canonical centimetres, rounded to 0.1 cm.
 * @param {number} inches
 */
export function inchesToCm(inches) {
  return Math.round(Number(inches) * 2.54 * 10) / 10;
}

/**
 * Convert canonical centimetres to display inches, rounded to 0.1 in.
 * @param {number} cm
 */
export function cmToInches(cm) {
  return Math.round((Number(cm) / 2.54) * 10) / 10;
}

/** Trim floating-point dust from a display value without changing its value. */
export function cleanNumber(value, decimals = 2) {
  const n = Number(value);
  if (!Number.isFinite(n)) return NaN;
  const factor = 10 ** Math.max(0, Math.min(6, decimals));
  return Math.round(n * factor) / factor;
}

/**
 * Format a numeric value for an editable field: plain ASCII decimal separator,
 * no grouping, no trailing zeros beyond `decimals`.
 * @param {number|string|null|undefined} value
 * @param {number} [decimals]
 */
export function formatNumberInput(value, decimals = 2) {
  if (value == null || value === '') return '';
  const n = cleanNumber(value, decimals);
  if (!Number.isFinite(n)) return '';
  let text = n.toFixed(Math.max(0, Math.min(6, decimals)));
  if (text.includes('.')) text = text.replace(/0+$/, '').replace(/\.$/, '');
  return text === '-0' ? '0' : text;
}

/** Human-readable range for an inline validation message. */
function rangeMessage(min, max, unit, integer) {
  const decimals = integer ? 0 : 2;
  const suffix = unit ? ` ${unit}` : '';
  const noun = integer ? 'whole number' : 'number';
  const minText = Number.isFinite(min) ? `${formatNumberInput(min, decimals)}${suffix}` : '';
  const maxText = Number.isFinite(max) ? `${formatNumberInput(max, decimals)}${suffix}` : '';
  if (minText && maxText) return `Enter a ${noun} between ${minText} and ${maxText}.`;
  if (minText) return `Enter a ${noun} of at least ${minText}.`;
  if (maxText) return `Enter a ${noun} up to ${maxText}.`;
  return 'Enter a valid number.';
}

/**
 * Parse a direct numeric entry. Accepts a dot or comma decimal separator and
 * pasted values with the expected unit suffix. Empty/incomplete input is not a
 * zero: it returns `{ empty: true }` so the caller can cancel or prompt.
 *
 * @param {unknown} raw
 * @param {{
 *   min?: number, max?: number, decimals?: number, integer?: boolean,
 *   unit?: string, unitAliases?: string[], label?: string,
 * }} [options]
 * @returns {{ ok: boolean, value?: number, empty?: boolean, error?: string }}
 */
export function parseNumericInput(raw, options = {}) {
  const {
    min = -Infinity, max = Infinity, decimals = 2, integer = false,
    unit = '', unitAliases = [],
  } = options;
  let text = String(raw == null ? '' : raw).trim();
  if (!text) return { ok: false, empty: true, error: 'Enter a value.' };

  // Normalise Unicode minus and spaces around signs/units.
  text = text
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ');
  const units = [unit, ...unitAliases].filter(Boolean).map((item) => String(item).toLowerCase());
  if (units.length) {
    const lower = text.toLowerCase();
    const suffix = units.find((item) => lower.endsWith(item));
    if (suffix) {
      text = text.slice(0, -suffix.length).trim();
      // Accept `4 ft` / `175 cm`; reject a bare unit with no number.
      if (!text) return { ok: false, empty: true, error: 'Enter a value.' };
    }
  }
  // A leading + is fine; strip spaces between sign and digits only.
  text = text.replace(/^([+-])\s+/, '$1');
  if (!DECIMAL_PATTERN.test(text) && !THOUSANDS_PATTERN.test(text)) {
    return { ok: false, error: integer ? 'Enter a whole number.' : 'Enter a valid number.' };
  }
  let normalized = text;
  const commaCount = (text.match(/,/g) || []).length;
  const groupedThousands = THOUSANDS_PATTERN.test(text) && (integer === true || commaCount > 1);
  if (groupedThousands) {
    normalized = normalized.replace(/,/g, '');
  } else {
    normalized = normalized.replace(',', '.');
  }
  const number = Number(normalized);
  if (!Number.isFinite(number)) return { ok: false, error: 'Enter a valid number.' };
  if (integer && !Number.isInteger(number)) return { ok: false, error: 'Enter a whole number.' };
  if (!integer && !Number.isInteger(number)) {
    const fractional = normalized.split('.')[1]?.length || 0;
    if (fractional > Math.max(0, decimals)) {
      return { ok: false, error: `Use at most ${Math.max(0, decimals)} decimal place${decimals === 1 ? '' : 's'}.` };
    }
  }
  if (number < min || number > max) {
    return { ok: false, error: rangeMessage(min, max, unit, integer) };
  }
  return { ok: true, value: cleanNumber(number, decimals) };
}

/**
 * Parse height into canonical centimetres. In imperial mode accepts plain
 * inches (70.9), feet/inches (5'10", 5 ft 10 in, 5ft 10) or centimetres if the
 * `cm` suffix is explicit; a bare number is interpreted in the selected unit.
 * @param {unknown} raw
 * @param {'cm'|'in'} [unit]
 * @returns {{ ok: boolean, value?: number, empty?: boolean, error?: string }}
 */
export function parseHeightInput(raw, unit = 'cm') {
  const rawText = String(raw == null ? '' : raw).trim();
  if (!rawText) return { ok: false, empty: true, error: 'Enter a height.' };
  const text = rawText
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[″”]/g, '"').replace(/[′’]/g, "'");

  if (unit === 'in') {
    // Explicit feet + inches: 5'10", 5 ft 10 in, 5ft 10, 5 feet 10 inches.
    const feetInches = /^(\d+(?:[.,]\d+)?)\s*(?:'|ft|feet)\s*(?:(\d+(?:[.,]\d+)?)\s*(?:"|in|inch|inches)?)?$/i.exec(text);
    if (feetInches) {
      const feet = Number(feetInches[1].replace(',', '.'));
      const inches = feetInches[2] == null ? 0 : Number(feetInches[2].replace(',', '.'));
      if (!Number.isFinite(feet) || !Number.isFinite(inches) || inches >= 12) {
        return { ok: false, error: 'Enter feet and inches like 5\'10" (inches under 12).' };
      }
      const cm = inchesToCm(feet * 12 + inches);
      if (cm < 50 || cm > 300) return { ok: false, error: 'Enter a height between 1 ft 8 in and 9 ft 10 in.' };
      return { ok: true, value: cm };
    }
    // Plain inches (optionally suffixed).
    const inches = parseNumericInput(text, {
      min: 20, max: 118, decimals: 1, unit: 'in', unitAliases: ['"', 'inch', 'inches'],
    });
    if (!inches.ok) return inches;
    const cm = inchesToCm(inches.value);
    if (cm < 50 || cm > 300) return { ok: false, error: 'Enter a height between 50 cm and 300 cm.' };
    return { ok: true, value: cm };
  }

  // Metric: accept a cm suffix; reject feet/inches text in metric mode.
  const cm = parseNumericInput(text, {
    min: 50, max: 300, decimals: 1, unit: 'cm', unitAliases: ['centimetres', 'centimeters'],
  });
  if (!cm.ok) return cm;
  return { ok: true, value: cm.value };
}

/** Display height in the athlete's selected measurement unit. */
export function formatHeightInput(cm, unit = 'cm') {
  if (cm == null || cm === '' || !Number.isFinite(Number(cm))) return '';
  return unit === 'in' ? formatNumberInput(cmToInches(Number(cm)), 1) : formatNumberInput(Number(cm), 1);
}

/** Secondary feet/inches label for imperial height entry. */
export function formatHeightFeetInches(cm) {
  if (cm == null || cm === '' || !Number.isFinite(Number(cm))) return '';
  const totalInches = cmToInches(Number(cm));
  const feet = Math.floor(totalInches / 12);
  const inches = cleanNumber(totalInches - feet * 12, 1);
  return `${feet} ft ${formatNumberInput(inches, 1)} in`;
}

/** Format grouped whole numbers (e.g. 12,500 steps) for display. */
export function formatGroupedInteger(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  return Math.round(n).toLocaleString('en-US');
}

/** Parse a grouped whole number field such as the Health Connect step goal. */
export function parseGroupedInteger(raw, { min = 0, max = Infinity } = {}) {
  const text = String(raw == null ? '' : raw).trim();
  if (!text) return { ok: false, empty: true, error: 'Enter a whole number.' };
  const cleaned = text.replace(/[,\s_]/g, '');
  if (!/^\d+$/.test(cleaned)) return { ok: false, error: 'Enter a whole number.' };
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < min || value > max) {
    const hasMin = Number.isFinite(min);
    const hasMax = Number.isFinite(max);
    const message = hasMin && hasMax
      ? `Enter a whole number between ${formatGroupedInteger(min)} and ${formatGroupedInteger(max)}.`
      : hasMin ? `Enter a whole number of at least ${formatGroupedInteger(min)}.`
        : hasMax ? `Enter a whole number up to ${formatGroupedInteger(max)}.`
          : 'Enter a whole number.';
    return { ok: false, error: message };
  }
  return { ok: true, value };
}

/** Format seconds as minutes:seconds for editable rest-duration fields. */
export function formatRestDuration(seconds) {
  const n = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}

/**
 * Parse a rest duration (`m:ss`, or plain seconds kept for legacy entry).
 * Seconds in `m:ss` must be 00–59; the total has a bounded range (0–600s).
 * @param {unknown} raw
 * @param {{allowZero?: boolean, minSeconds?: number, maxSeconds?: number}} [options]
 */
export function parseRestInput(raw, { allowZero = false, minSeconds = 30, maxSeconds = 600 } = {}) {
  const text = String(raw == null ? '' : raw).trim();
  if (!text) return { ok: false, empty: true, error: 'Enter a rest duration like 1:30.' };
  if (/^[+-]/.test(text)) return { ok: false, error: 'Enter a rest duration like 1:30.' };
  const clock = /^(\d{1,2}):(\d{2})$/.exec(text);
  let seconds;
  if (clock) {
    const minutes = Number(clock[1]);
    const secs = Number(clock[2]);
    if (secs >= 60) return { ok: false, error: 'Seconds must be 00–59.' };
    seconds = minutes * 60 + secs;
  } else if (/^\d+$/.test(text)) {
    seconds = Number(text);
  } else {
    return { ok: false, error: 'Use minutes:seconds, e.g. 2:30.' };
  }
  const lower = allowZero ? 0 : minSeconds;
  if (!Number.isFinite(seconds) || seconds < lower || seconds > maxSeconds) {
    return { ok: false, error: `Enter ${formatRestDuration(lower)}–${formatRestDuration(maxSeconds)}.` };
  }
  return { ok: true, seconds };
}

/**
 * Parse a `HH:MM` time value from a native time input.
 * @param {unknown} raw
 * @returns {{ok: boolean, value?: {hour: number, minute: number}, error?: string}}
 */
export function parseClockTime(raw) {
  const text = String(raw == null ? '' : raw).trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(text);
  if (!match) return { ok: false, error: 'Choose a time.' };
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour > 23 || minute > 59) {
    return { ok: false, error: 'Choose a valid time.' };
  }
  return { ok: true, value: { hour, minute } };
}
