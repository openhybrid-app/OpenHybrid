// @ts-check
// =============================================================================
// TRAINING PROMPT BUDGET — at most one prompt per slot per calendar day.
//
// The athlete can opt into a morning workout reminder AND an evening streak
// alert, but never two of the same slot. The budget is DEVICE-LOCAL
// presentation state (like the rest-timer snapshot): it is deliberately not in
// appState, so it never enters export/import, the schema or another device.
//
// The Android OS alarm fires outside JS, so its delivery date is merged in via
// `mergeNativeMorning` (the bridge persists `lastReminderPromptDate`). That is
// what stops the morning reminder and the missed-session catch-up from both
// prompting on the same day.
// =============================================================================

export const REMINDER_SLOTS = Object.freeze({
  MORNING: 'morning',
  EVENING: 'evening',
});

const STORAGE_KEY = 'hybrid_notification_budget_v1';

/**
 * @returns {Storage|null}
 */
function defaultStore() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

/**
 * @param {Storage|null} store
 * @returns {{ date?: string, morning?: boolean, evening?: boolean }|null}
 */
function readRaw(store) {
  if (!store || typeof store.getItem !== 'function') return null;
  try {
    const raw = JSON.parse(store.getItem(STORAGE_KEY) || 'null');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  } catch {
    return null;
  }
}

/**
 * The slots already used on `dateISO`.
 *
 * @param {string} dateISO
 * @param {Storage|null} [store]
 * @returns {{ date: string, morning: boolean, evening: boolean }}
 */
export function readBudget(dateISO, store = defaultStore()) {
  const raw = readRaw(store);
  if (!raw || raw.date !== dateISO) return { date: dateISO, morning: false, evening: false };
  return { date: dateISO, morning: raw.morning === true, evening: raw.evening === true };
}

/**
 * @param {string} dateISO
 * @param {string} slot
 * @param {Storage|null} [store]
 */
export function isSlotUsed(dateISO, slot, store = defaultStore()) {
  if (slot !== REMINDER_SLOTS.MORNING && slot !== REMINDER_SLOTS.EVENING) return false;
  return readBudget(dateISO, store)[slot] === true;
}

/**
 * Record a delivered prompt for one slot. Idempotent.
 *
 * @param {string} dateISO
 * @param {string} slot
 * @param {Storage|null} [store]
 * @returns {boolean} true when the slot was newly marked
 */
export function markSlot(dateISO, slot, store = defaultStore()) {
  if (slot !== REMINDER_SLOTS.MORNING && slot !== REMINDER_SLOTS.EVENING) return false;
  if (!dateISO || !store || typeof store.setItem !== 'function') return false;
  const current = readBudget(dateISO, store);
  if (current[slot]) return false;
  const next = { date: dateISO, morning: current.morning, evening: current.evening, [slot]: true };
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

/**
 * Fold the Android alarm's delivered date into the morning slot.
 *
 * @param {string} dateISO today in the athlete's calendar
 * @param {string} nativeDateISO the bridge's last delivered prompt date
 * @param {Storage|null} [store]
 * @returns {boolean}
 */
export function mergeNativeMorning(dateISO, nativeDateISO, store = defaultStore()) {
  if (!dateISO || nativeDateISO !== dateISO) return false;
  return markSlot(dateISO, REMINDER_SLOTS.MORNING, store);
}

/**
 * Forget the stored budget (tests / a settings reset). Never needed on a normal
 * day rollover: a stale date reads as empty.
 *
 * @param {Storage|null} [store]
 */
export function clearBudget(store = defaultStore()) {
  if (!store || typeof store.removeItem !== 'function') return;
  try { store.removeItem(STORAGE_KEY); } catch { /* storage unavailable */ }
}
