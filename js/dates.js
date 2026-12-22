// @ts-check
// ==========================================
// DATE HELPERS (dates.js)
// ==========================================
// Two sets of helpers live here:
//
//   DISPLAY helpers (todayKey, dateKey, formatDayMonth, formatDayMonthShort,
//     formatWeekRange) — calendar keys rendered for humans, never ISO in copy
//   SCHEDULE helpers (slotDate, slotDateISO, estimateWeekStart, daysBetween) —
//     UTC-based so week slot maths is timezone-independent
// ==========================================
// DISPLAY helpers default to the *device* timezone so date keys match whatever
// calendar day the user is actually on, anywhere in the world. Previously this
// was hardcoded to Australia/Sydney, which mis-dated "today", streaks and the
// activity calendar for every user outside AEST/AEDT.
// ==========================================
function resolveDeviceTz() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) return tz;
  } catch (_) { /* Intl unavailable (very old WebView / test shim) */ }
  return 'Australia/Sydney';
}
export const DEFAULT_TZ = resolveDeviceTz();

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const pad2 = (n) => String(n).padStart(2, '0');
const MONTH_ABBR = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function validDateOnly(value) {
  if (typeof value !== 'string' || !DATE_ONLY.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d;
}

/** Parse an explicit ISO timestamp, rejecting normalized dates and times. */
export function parseISOTimestamp(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  if (!match || !validDateOnly(match[1])) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

/**
 * Canonical local calendar-day key (YYYY-MM-DD) for a stored date/timestamp.
 * Date-only strings are intentional calendar days and are never reparsed through
 * UTC. Timestamps and Date objects are converted in `tz` (the device timezone by
 * default). Invalid input returns null; it never silently becomes "today".
 * @param {unknown} value
 * @param {string} [tz]
 * @returns {string|null}
 */
export function localDayKey(value, tz = DEFAULT_TZ) {
  if (value == null || value === '') return null;
  if (typeof value === 'string' && DATE_ONLY.test(value)) {
    return validDateOnly(value) ? value : null;
  }

  const d = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(d.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(d);
    const part = (type) => parts.find(p => p.type === type)?.value;
    const year = part('year'), month = part('month'), day = part('day');
    return year && month && day ? `${year}-${month}-${day}` : null;
  } catch (_) {
    // `DEFAULT_TZ` is the runtime timezone, so local getters remain an honest
    // fallback when Intl is unavailable. An explicit unsupported timezone must
    // fail closed rather than falling back to UTC and shifting the day.
    if (tz !== DEFAULT_TZ) return null;
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }
}

/**
 * Monday of the calendar week containing `value`, as a YYYY-MM-DD key.
 *
 * Program slots are Monday-indexed (`DAY_ORDER` in week-strip/logged-days), so
 * this is the only safe anchor for `resolveSlotDate`. Storing the activation day
 * itself (e.g. Friday) as `weekStartedAt` shifted every weekday: Monday 20 Nov
 * became "today" on Friday 20 Nov.
 *
 * This is the PROGRAM-WEEK anchor and always Monday, regardless of
 * `settings.weekStartDay`: a program week is a plan index over Monday-indexed
 * slots. Calendar weeks (analytics, rails, History) use
 * `calendarWeekStart(date, weekStartDay)` instead.
 *
 * Date-only values are kept as intentional calendar days; timestamps are
 * resolved in `tz` first.
 * @param {unknown} [value]
 * @param {string} [tz]
 */
export function startOfProgramWeek(value = new Date(), tz = DEFAULT_TZ) {
  const key = localDayKey(value, tz);
  if (!key) return null;
  const [y, m, d] = key.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
  const offset = dow === 0 ? -6 : 1 - dow;
  return addDaysISO(key, offset);
}

/**
 * The CALENDAR week a date belongs to, as a YYYY-MM-DD key, honouring the
 * athlete's `settings.weekStartDay` (Monday by default, Sunday optional).
 *
 * This is the one calendar-week rule. It is deliberately NOT the program-week
 * anchor (`startOfProgramWeek`): a program week is a plan index built from
 * Monday-indexed day slots, so it must not move when the athlete's calendar
 * preference changes. Analytics, Home's rail, History and every "this week"
 * total read THIS; the plan keeps its own Monday slots.
 *
 * Date-only values are kept as intentional calendar days; timestamps are
 * resolved in `tz` first. Noon-UTC arithmetic keeps the key DST-independent.
 * @param {unknown} dateISO
 * @param {'mon'|'sun'|string} [weekStartDay]
 * @param {string} [tz]
 * @returns {string|null}
 */
export function calendarWeekStart(dateISO, weekStartDay = 'mon', tz = DEFAULT_TZ) {
  const key = localDayKey(dateISO, tz);
  if (!key) return null;
  const [y, m, d] = key.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay(); // 0=Sun..6=Sat
  const start = weekStartDay === 'sun' ? 0 : 1;
  return addDaysISO(key, -((dow - start + 7) % 7));
}

// Returns YYYY-MM-DD for today in the given timezone.
export function todayKey(tz = DEFAULT_TZ, now = new Date()) {
  const key = localDayKey(now, tz);
  if (!key) throw new RangeError(`Unable to resolve calendar day for timezone: ${tz}`);
  return key;
}

// Returns YYYY-MM-DD for any Date object (or ISO string) in the given timezone.
export function dateKey(date = new Date(), tz = DEFAULT_TZ) {
  const key = localDayKey(date, tz);
  if (!key) throw new RangeError('Invalid date');
  return key;
}

// Which program day slot (`sun`…`sat`) the given instant falls on, in the given
// timezone. The calendar key is resolved first and then parsed at UTC noon, so
// the weekday is stable on a device whose process timezone differs from the one
// it displays — three separate inline copies of this existed before, and only
// the timezone-aware one is correct.
const PROGRAM_DAY_SLOTS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export function todayProgramDay(now = new Date(), tz = DEFAULT_TZ) {
  return PROGRAM_DAY_SLOTS[new Date(`${dateKey(now, tz)}T12:00:00Z`).getUTCDay()];
}

// Add whole calendar days to a YYYY-MM-DD key. Noon-UTC arithmetic is immune to
// local DST gaps/folds because the input/output are calendar keys, not instants.
export function addDaysISO(dateISO, n) {
  const key = localDayKey(dateISO);
  const amount = Number(n);
  if (!key || !Number.isInteger(amount)) return null;
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  dt.setUTCDate(dt.getUTCDate() + amount);
  return dt.toISOString().slice(0, 10);
}

// Returns 'D/M' for an intentional calendar key. No timezone conversion is
// involved: 2026-07-14 must display as 14/7 everywhere.
export function formatDayMonth(dateStr) {
  const key = localDayKey(dateStr);
  if (!key) return '';
  const [, month, day] = key.split('-').map(Number);
  return `${day}/${month}`;
}

/**
 * The one "22 Nov" formatter. The Strength and Recovery metric details had each
 * grown a private copy of this, so the same date could be worded differently on
 * two screens that sit side by side.
 *
 * Calendar keys only — no Date parsing, so a timezone can never move the day.
 * Returns '' for an invalid key (callers label it "Date unavailable").
 * @param {string} dateISO
 * @param {{ year?: boolean }} [options] `year: true` → "22 Nov 2026"
 */
export function formatDayMonthShort(dateISO, { year = false } = {}) {
  const key = localDayKey(dateISO);
  if (!key) return '';
  const [y, m, d] = key.split('-').map(Number);
  return `${d} ${MONTH_ABBR[m - 1]}${year ? ` ${y}` : ''}`;
}

// ==========================================
// SCHEDULE HELPERS (UTC-based)
// ==========================================
const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

// Returns a Date offset from the week-start ISO string by the day-key's slot index.
// Returns null for missing or invalid inputs.
export function slotDate(weekStartISO, dayKey) {
  if (!weekStartISO) return null;
  const base = new Date(weekStartISO);
  if (isNaN(base.getTime())) return null;
  const offset = DAY_ORDER.indexOf(dayKey);
  if (offset === -1) return null;
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + offset);
  return d;
}

// Returns YYYY-MM-DD for a given weekday slot within a week.
export function slotDateISO(weekStartISO, dayKey) {
  const d = slotDate(weekStartISO, dayKey);
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

// Returns the ISO start of `targetWeekNum` given the known start of `currentWeekNum`.
export function estimateWeekStart(weekStartISO, currentWeekNum, targetWeekNum) {
  const base = new Date(weekStartISO);
  base.setUTCDate(base.getUTCDate() + (targetWeekNum - currentWeekNum) * 7);
  return base.toISOString();
}

// Returns the signed whole-day difference (b − a) between two YYYY-MM-DD strings.
// Returns null if either string is invalid.
export function daysBetween(a, b) {
  const da = new Date(a + 'T00:00:00Z');
  const db = new Date(b + 'T00:00:00Z');
  if (isNaN(da.getTime()) || isNaN(db.getTime())) return null;
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

/**
 * Human range for week labels (start and end follow the athlete's week start):
 * "23–29 Nov", "30 Nov – 6 Dec" or "28 Dec 2026 – 3 Jan 2027". Calendar keys
 * only — no Date parsing, so a timezone can never move the day. Returns '' for
 * an invalid key.
 * @param {string} startISO
 * @param {string} endISO
 */
export function formatWeekRange(startISO, endISO) {
  const start = localDayKey(startISO);
  const end = localDayKey(endISO);
  if (!start || !end) return '';
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  if (sy !== ey) return `${sd} ${MONTH_ABBR[sm - 1]} ${sy} – ${ed} ${MONTH_ABBR[em - 1]} ${ey}`;
  if (sm !== em) return `${sd} ${MONTH_ABBR[sm - 1]} – ${ed} ${MONTH_ABBR[em - 1]}`;
  return `${sd}–${ed} ${MONTH_ABBR[sm - 1]}`;
}
