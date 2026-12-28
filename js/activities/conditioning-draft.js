// @ts-check
// Device-local recovery journal, deliberately outside portable workout data.
// A stable manual activity id makes finish retry/reload idempotent.
export const CONDITIONING_DRAFT_KEY = 'hybrid_engine_v2_state_active_conditioning_session';

/** @param {any} draft @param {number} now */
export function conditioningTiming(draft, now = Date.now()) {
  if (!draft || draft.startedAt == null) return { activeMs: 0, elapsedMs: 0 };
  const elapsedMs = Math.max(0, now - draft.startedAt);
  const activeMs = Math.max(0, draft.accumulatedMs + (draft.runningSince == null ? 0 : Math.max(0, now - draft.runningSince)));
  return { activeMs: Math.min(activeMs, elapsedMs), elapsedMs };
}

/** @param {any} storage */
export function readConditioningDraft(storage) {
  try {
    const raw = storage.getItem(CONDITIONING_DRAFT_KEY);
    if (raw == null) return { ok: true, raw: null, draft: null };
    const d = JSON.parse(raw);
    if (!d || d.version !== 1 || typeof d.id !== 'string' || !/^manual_cond_[a-z0-9]{1,64}$/.test(d.id)
        || !Number.isFinite(d.startedAt) || d.startedAt < 0
        || !Number.isFinite(d.accumulatedMs) || d.accumulatedMs < 0
        || (d.runningSince !== null && (!Number.isFinite(d.runningSince) || d.runningSince < d.startedAt))
        || typeof d.localDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.localDate)
        || typeof d.startTime !== 'string' || !/^\d{2}:\d{2}$/.test(d.startTime)
        || !d.fields || typeof d.fields !== 'object') return { ok: false, raw, draft: null };
    return { ok: true, raw, draft: d };
  } catch { return { ok: false, raw: null, draft: null }; }
}

/** Compare-and-write: stale sheets must not overwrite another sheet's journal.
 * @param {any} storage @param {string|null} expected @param {any} next
 */
export function writeConditioningDraft(storage, expected, next) {
  try {
    if (storage.getItem(CONDITIONING_DRAFT_KEY) !== expected) return { ok: false, raw: expected };
    const raw = next == null ? null : JSON.stringify(next);
    if (raw == null) storage.removeItem(CONDITIONING_DRAFT_KEY);
    else storage.setItem(CONDITIONING_DRAFT_KEY, raw);
    return { ok: true, raw };
  } catch { return { ok: false, raw: expected }; }
}
