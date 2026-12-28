// @ts-check
// =============================================================================
// AUTOMATIC GARMIN SYNCHRONISATION (js/health/garmin-sync.js)
//
// Pure trigger/staleness/backoff/status/pending-expectation decisions plus the
// browser-side coordinator. No credentials ever enter this module: native holds
// the AndroidKeyStore-protected API key/token and stages bounded background
// results encrypted for foreground handoff. Native WorkManager owns retrieval
// while the WebView is closed; this module coalesces foreground triggers,
// drains staged data transactionally, and schedules bounded post-workout checks.
// =============================================================================
import {
  isGarminBridgeAvailable,
  syncGarmin,
  drainGarminStagedSync,
  getGarminNativeSyncStatus,
  configureGarminNativeSync,
  scheduleGarminNativeSync,
  cancelGarminNativeScheduledSync,
} from './garmin-bridge.js';
import {
  defaultGarminState, sanitizeGarminState,
} from './garmin-model.js';
import { runSessionsForDay } from '../state/run-sessions.js';
import { recordingMatchesSession } from '../activities/attachment-scope.js';
import { strengthActivityKey, runActivityKey } from '../activities/titles.js';
import { moduleEnabled } from '../modules.js';

export const AUTO_SYNC_STALE_MS = 15 * 60 * 1000;
export const FOREGROUND_MIN_GAP_MS = 2 * 60 * 1000;
export const SURFACE_MIN_GAP_MS = 5 * 60 * 1000;
export const POST_WORKOUT_RETRY_DELAYS_MS = Object.freeze([
  20_000, 60_000, 180_000, 600_000, 1_800_000, 3_600_000,
]);
export const PENDING_RETRY_WINDOW_MS = 6 * 60 * 60 * 1000;
export const PENDING_PRUNE_MS = 14 * 24 * 60 * 60 * 1000;
export const PENDING_MAX_ENTRIES = 25;

const DAY_MS = 86_400_000;
const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const finite = (value, min = 0, max = 1e15) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

function garminOf(state) {
  if (!state || typeof state !== 'object') return null;
  if (!isRecord(state.garmin)) state.garmin = defaultGarminState();
  return state.garmin;
}

function minGapForReason(reason) {
  if (reason === 'connect' || reason === 'post-workout' || reason === 'manual') return 0;
  if (reason === 'surface') return SURFACE_MIN_GAP_MS;
  return FOREGROUND_MIN_GAP_MS;
}

/** Pure decision: should an automatic sync run now? */
export function shouldAutoSync(
  g,
  { reason = 'foreground', now = Date.now(), online = true, forced = false } = {},
) {
  if (!isRecord(g) || g.configured !== true) return { due: false, why: 'not-configured' };
  if (g.syncHealth === false && g.syncActivities === false) return { due: false, why: 'scope-off' };
  if (online === false && reason !== 'connect') return { due: false, why: 'offline' };
  if (g.lastError === 'key-rejected' && !forced && reason !== 'connect') {
    return { due: false, why: 'connection-needs-attention' };
  }
  const explicit = forced || reason === 'connect' || reason === 'post-workout' || reason === 'manual';
  const lastAttempt = finite(g.lastAutoAttemptAt) ?? 0;
  if (now < lastAttempt) return { due: false, why: 'clock-skew' };
  if (!explicit) {
    const gap = minGapForReason(reason);
    if (lastAttempt > 0 && now - lastAttempt < gap) return { due: false, why: 'coalesced' };
    const nextAt = finite(g.nextAutoSyncAt) ?? 0;
    if (nextAt > now) return { due: false, why: 'backoff' };
    if (reason === 'foreground' || reason === 'cold-start' || reason === 'online' || reason === 'surface') {
      const lastSync = finite(g.lastSync) ?? 0;
      if (lastSync > 0 && now - lastSync < AUTO_SYNC_STALE_MS) return { due: false, why: 'fresh' };
    }
  }
  return { due: true, why: explicit ? 'explicit' : 'due' };
}

/** Deterministic bounded backoff for automatic failures. */
export function backoffDelayForFailure(code, consecutiveFailures = 1, { reason = 'foreground' } = {}) {
  const failures = Math.max(1, Math.round(Number(consecutiveFailures) || 1));
  const text = String(code || 'sync-failed');
  if (text === 'key-rejected' || text === 'invalid-token' || text === 'auth-rejected') return 6 * 60 * 60 * 1000;
  if (text === 'rate-limited' || text === 'http-429') {
    return Math.min(60 * 60 * 1000, 15 * 60 * 1000 * 2 ** Math.min(2, failures - 1));
  }
  if (text === 'timeout' || text === 'network-error' || text === 'provider-unavailable') {
    return Math.min(15 * 60 * 1000, 30_000 * 2 ** Math.min(4, failures - 1));
  }
  if (text.startsWith('storage-') || text === 'token-storage-error') return 60 * 60 * 1000;
  if (reason === 'post-workout') return 60_000;
  return Math.min(15 * 60 * 1000, 60_000 * 2 ** Math.min(4, failures - 1));
}

export function pendingRetryDelay(attempt = 0) {
  const index = Math.max(0, Math.floor(Number(attempt) || 0));
  return POST_WORKOUT_RETRY_DELAYS_MS[index] ?? null;
}

/** Relative freshness copy: "Updated just now", "Updated 12 minutes ago", etc. */
export function relativeUpdatedLabel(lastSync, now = Date.now()) {
  const ts = finite(lastSync);
  if (!ts) return 'Not synced yet';
  const diff = Math.max(0, now - ts);
  if (diff < 60_000) return 'Updated just now';
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `Updated ${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Updated ${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `Updated ${days} day${days === 1 ? '' : 's'} ago`;
  try {
    return `Updated ${new Date(ts).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}`;
  } catch { return 'Updated previously'; }
}

/** Render-friendly status model shared by Connected services and Home. */
export function buildGarminSyncStatusModel(state, {
  now = Date.now(), online = true, syncing = false, nativeStatus = null,
} = {}) {
  const g = isRecord(state?.garmin) ? state.garmin : defaultGarminState();
  const activities = isRecord(g.activities) ? g.activities : {};
  const reviewCount = Object.values(activities).filter((meta) => isRecord(meta) && meta.state === 'needs-review').length;
  const errorCount = Object.values(activities).filter((meta) => isRecord(meta) && meta.state === 'error').length;
  const pending = Array.isArray(g.pendingRecordings) ? g.pendingRecordings : [];
  const pendingWaiting = pending.filter((entry) => isRecord(entry)
    && (finite(entry.nextCheckAt) != null || now - (finite(entry.createdAt) ?? 0) < 24 * 60 * 60 * 1000));
  const stagedAvailable = nativeStatus?.hasStaged === true;
  const base = {
    configured: g.configured === true,
    connected: g.connected === true,
    lastSync: finite(g.lastSync),
    pendingCount: pendingWaiting.length,
    reviewCount,
    errorCount,
    stagedAvailable,
    canSync: g.configured === true && online !== false,
    nextAutoSyncAt: finite(g.nextAutoSyncAt),
    updatedLabel: relativeUpdatedLabel(g.lastSync, now),
  };
  if (g.configured !== true) {
    return { ...base, key: 'off', label: 'Not connected', copy: 'Add your own Garmin Connect Personal API key.', tone: 'muted' };
  }
  if (g.lastError) {
    return {
      ...base,
      key: 'attention',
      label: 'Connection requires attention',
      copy: '',
      tone: 'warn',
      errorCode: String(g.lastError),
    };
  }
  if (reviewCount > 0) {
    return {
      ...base,
      key: 'review',
      label: 'Some activities need review',
      copy: `${reviewCount} Garmin recording${reviewCount === 1 ? '' : 's'} waiting for your decision.`,
      tone: 'warn',
    };
  }
  if (errorCount > 0) {
    return {
      ...base,
      key: 'error',
      label: 'Some activities could not be imported',
      copy: `${errorCount} recording${errorCount === 1 ? '' : 's'} will retry automatically.`,
      tone: 'warn',
    };
  }
  if (online === false) {
    return { ...base, key: 'offline', label: 'Offline', copy: 'Garmin will sync when the connection returns.', tone: 'muted' };
  }
  if (syncing) {
    return { ...base, key: 'syncing', label: 'Syncing activity', copy: 'Checking Garmin Connect.', tone: 'info' };
  }
  if (pendingWaiting.length > 0) {
    return {
      ...base,
      key: 'waiting',
      label: 'Waiting for Garmin',
      copy: 'The Garmin recording will link automatically when it arrives.',
      tone: 'info',
    };
  }
  if (stagedAvailable) {
    return { ...base, key: 'staged', label: 'New Garmin data ready', copy: 'Applying background update.', tone: 'info' };
  }
  return {
    ...base,
    key: 'updated',
    label: base.updatedLabel,
    copy: g.lastSync ? 'Garmin health and recordings update automatically.' : 'Garmin will sync automatically.',
    tone: 'ok',
  };
}

/** Collapse a finish event into a durable bounded pending recording expectation. */
export function pendingExpectationFromFinish(state, detail = {}, { now = Date.now() } = {}) {
  if (!state || !detail || detail.outcome === 'not-started') return null;
  const weekKey = String(detail.weekKey ?? detail.week ?? '');
  const day = String(detail.day ?? '');
  const week = state.weeks?.[weekKey];
  if (!week || !day) return null;
  const dateISO = /^\d{4}-\d{2}-\d{2}$/.test(String(week.dates?.[day] || '')) ? week.dates[day] : null;
  if (!dateISO) return null;
  const runSessionId = detail.sessionId || null;
  const exactRun = runSessionId ? runSessionsForDay(week, day).find((run) => run.sessionId === runSessionId) : null;
  const stats = week.gymStats?.[day] || {};
  const lifts = week.lifts?.[day] || {};
  const hasStrength = Object.values(lifts).some((sets) => Array.isArray(sets) && sets.some((set) => set?.c === true));
  const kind = detail.kind === 'run' || exactRun ? 'run' : (hasStrength || detail.kind === 'strength' ? 'strength' : 'activity');
  const run = exactRun || (kind === 'run' ? runSessionsForDay(week, day)[0] : null);
  const startTs = finite(kind === 'run' ? run?.startTs : stats.startTs);
  const finishedAt = finite(kind === 'run' ? run?.updatedTs : stats.finishedAt) ?? now;
  const id = `pending:${weekKey}:${day}:${kind}:${detail.sessionId || week.sessionId || 'day'}`;
  return {
    id: id.slice(0, 120),
    kind,
    weekKey: String(weekKey).slice(0, 80),
    day,
    sessionId: detail.sessionId ? String(detail.sessionId).slice(0, 80) : null,
    dateISO,
    startTs,
    finishedAt,
    createdAt: now,
    attempts: 0,
    nextCheckAt: now + POST_WORKOUT_RETRY_DELAYS_MS[0],
  };
}

export function addPendingExpectation(g, expectation) {
  if (!isRecord(g) || !expectation) return false;
  if (!Array.isArray(g.pendingRecordings)) g.pendingRecordings = [];
  const existing = g.pendingRecordings.find((entry) => entry?.id === expectation.id);
  if (existing) return false;
  g.pendingRecordings.push(expectation);
  if (g.pendingRecordings.length > PENDING_MAX_ENTRIES) {
    g.pendingRecordings = g.pendingRecordings
      .sort((a, b) => Number(b?.createdAt || 0) - Number(a?.createdAt || 0))
      .slice(0, PENDING_MAX_ENTRIES);
  }
  return true;
}

function expectationResolved(state, entry) {
  const week = state?.weeks?.[entry.weekKey];
  if (!week) return true;
  const runs = runSessionsForDay(week, entry.day);
  const target = entry.kind === 'run'
    ? (entry.sessionId ? runs.find(run => run.sessionId === entry.sessionId) : runs[0])
    : null;
  const id = entry.kind === 'run'
    ? (target ? runActivityKey(entry.weekKey, entry.day, target.sessionId || null, runs.indexOf(target)) : null)
    : strengthActivityKey(entry.weekKey, entry.day, week.sessionId || null);
  const attachedId = entry.kind === 'run' ? target?.recordingId : week.attachedRecordingId;
  if (attachedId) {
    const rec = state.activityRecordings?.[attachedId];
    // An exact run pointer is authoritative unless the recording explicitly
    // identifies a different session. A week pointer needs day/session scope.
    const exactRun = entry.kind === 'run' && id && rec
      && (!rec.attachedWeekKey || String(rec.attachedWeekKey) === String(entry.weekKey))
      && (!rec.attachedDay || rec.attachedDay === entry.day)
      && (!rec.linkedActivityId || rec.linkedActivityId === id);
    if (rec?.provider?.provider === 'garmin' && (exactRun
        || (id && recordingMatchesSession(rec, week, entry.weekKey, entry.day, id, entry.kind)))) return true;
  }
  // Any Garmin provider activity synced to this exact slot resolves the wait.
  return Object.values(state.garmin?.activities || {}).some((meta) => {
    if (!isRecord(meta) || meta.provider !== 'garmin') {
      if (!isRecord(meta) || meta.state !== 'synced' || !meta.recordingId) return false;
    }
    const rec = meta.recordingId ? state.activityRecordings?.[meta.recordingId] : null;
    return rec?.provider?.provider === 'garmin'
      && rec.attachedWeekKey === entry.weekKey
      && rec.attachedDay === entry.day
      && (entry.kind === 'activity'
        || (id && recordingMatchesSession(rec, week, entry.weekKey, entry.day, id, entry.kind)));
  });
}

/** Remove matched/expired expectations and advance retry schedules. */
export function reconcilePendingExpectations(state, { now = Date.now(), synced = false } = {}) {
  const g = garminOf(state);
  if (!g) return { pending: [], due: [] };
  const list = Array.isArray(g.pendingRecordings) ? g.pendingRecordings : [];
  const kept = [];
  for (const entry of list) {
    if (!isRecord(entry)) continue;
    if (now - (finite(entry.createdAt) ?? 0) > PENDING_PRUNE_MS) continue;
    if (expectationResolved(state, entry)) continue;
    let next = { ...entry };
    if (synced && finite(next.nextCheckAt) != null && now >= (finite(next.nextCheckAt) ?? now)) {
      const attempts = Math.max(0, Math.round(Number(next.attempts) || 0)) + 1;
      const delay = pendingRetryDelay(attempts);
      const withinWindow = now - (finite(next.createdAt) ?? now) <= PENDING_RETRY_WINDOW_MS;
      next = { ...next, attempts, nextCheckAt: delay != null && withinWindow ? now + delay : null };
    }
    kept.push(next);
  }
  const bounded = kept.slice(-PENDING_MAX_ENTRIES);
  g.pendingRecordings = bounded;
  return {
    pending: bounded,
    due: bounded.filter((entry) => finite(entry.nextCheckAt) != null && now >= (finite(entry.nextCheckAt) ?? now)),
  };
}

/** Record a finished workout as a durable expectation; pruning remains bounded. */
export function recordPendingFromFinish(state, detail = {}, options = {}) {
  const g = garminOf(state);
  if (!g || g.configured !== true) return { ok: false, pending: null };
  const expectation = pendingExpectationFromFinish(state, detail, options);
  if (!expectation) return { ok: false, pending: null };
  const added = addPendingExpectation(g, expectation);
  state.garmin = sanitizeGarminState(g, { preserveConnection: true });
  return { ok: added, pending: expectation };
}

// ── runtime coordinator ─────────────────────────────────────────────────────

let _runtime = null;
let _inflight = null;
let _retryTimer = null;
let _surfaceEntryCount = 0;

function onlineNow() {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

function visibleNow() {
  if (typeof document === 'undefined') return true;
  return document.visibilityState !== 'hidden';
}

async function configureNativeScope(g) {
  if (!isGarminBridgeAvailable() || !isRecord(g)) return;
  try {
    await configureGarminNativeSync({
      syncHealth: g.syncHealth !== false,
      syncActivities: g.syncActivities !== false,
    });
  } catch { /* background configuration is best effort */ }
}

/** Schedule the next durable pending expectation check (foreground timer plus
 * a slightly later WorkManager fallback if the app is backgrounded/killed). */
export async function schedulePendingRetry(state, saveState, { now = Date.now(), registerTimer = null } = {}) {
  const g = garminOf(state);
  if (!g) return { nextCheckAt: null };
  const reconciled = reconcilePendingExpectations(state, { now, synced: false });
  state.garmin = sanitizeGarminState(g, { preserveConnection: true });
  try { if (typeof saveState === 'function') await saveState(true); } catch { /* saved opportunistically */ }
  const scheduled = reconciled.pending
    .map((entry) => finite(entry.nextCheckAt))
    .filter((value) => value != null && value > now);
  const nextCheckAt = scheduled.length ? Math.min(...scheduled) : null;
  if (nextCheckAt == null) {
    try { await cancelGarminNativeScheduledSync(); } catch { /* best effort */ }
    return { nextCheckAt: null };
  }
  if (isGarminBridgeAvailable()) {
    try { await scheduleGarminNativeSync('post-workout', Math.max(1000, nextCheckAt - now + 15_000)); } catch { /* WorkManager unavailable */ }
  }
  if (typeof registerTimer === 'function') registerTimer(nextCheckAt - now);
  return { nextCheckAt };
}

/** Coalesced foreground/background coordinator. Safe in browsers without the
 * native bridge and under the minimal Node smoke DOM. */
export async function autoSyncGarmin(getState, saveState, {
  reason = 'foreground', forced = false, maxDownloads = 10, now = Date.now(),
  online = onlineNow(), onStateChange = null, scheduleTimer = null,
} = {}) {
  const state = typeof getState === 'function' ? getState() : null;
  if (!state) return { ok: false, skipped: true, why: 'bridge-unavailable' };
  // A hidden/inactive Health module must not keep syncing, scheduling native
  // WorkManager checks or draining staged provider data in the background.
  if (!moduleEnabled(state, 'health')) return { ok: true, skipped: true, why: 'module-off' };
  if (!isGarminBridgeAvailable()) return { ok: false, skipped: true, why: 'bridge-unavailable' };
  const g = garminOf(state);
  const decision = shouldAutoSync(g, { reason, now, online, forced });
  if (!decision.due) return { ok: true, skipped: true, why: decision.why };
  if (_inflight) return _inflight;
  _inflight = (async () => {
    const attemptAt = now;
    g.lastAutoAttemptAt = attemptAt;
    g.lastAutoTrigger = String(reason).slice(0, 24);
    try { if (typeof saveState === 'function') await saveState(true); } catch { /* opportunistic */ }
    if (typeof onStateChange === 'function') { try { onStateChange({ syncing: true, reason }); } catch { /* view refresh best effort */ } }
    try {
      /** @type {any} */
      let staged = await drainGarminStagedSync(state, saveState, { maxDownloads });
      const stagedFresh = staged?.applied === true
        && finite(staged.stagedAt) != null && attemptAt - Number(staged.stagedAt) < FOREGROUND_MIN_GAP_MS;
      const isPostWorkout = reason === 'post-workout';
      const isConnect = reason === 'connect';
      if (isConnect || reason === 'cold-start' || reason === 'foreground' || reason === 'online') await configureNativeScope(g);
      /** @type {any} */
      let result = staged?.applied === true ? { ok: true, ...staged } : { ok: true, skipped: true };
      if (!stagedFresh || isConnect) {
        if (isPostWorkout) {
          result = await syncGarmin(state, saveState, {
            days: 7, recentDays: 0, activityLimit: 50, maxDownloads, syncHealth: false,
            syncActivities: true, timeoutMs: 60000, now: Date.now(),
          });
        } else {
          const days = g.lastSync ? 14 : 30;
          result = await syncGarmin(state, saveState, {
            days, recentDays: 2, activityLimit: 50, maxDownloads,
            syncHealth: g.syncHealth !== false, syncActivities: g.syncActivities !== false,
            timeoutMs: 120000, now: Date.now(),
          });
        }
        if (result && result.ok === false) {
          throw Object.assign(new Error(String(result.reason || 'sync-failed').slice(0, 64)), { code: String(result.reason || 'sync-failed').slice(0, 64) });
        }
      }
      if (staged?.applied === true) {
        // A fresh staged result already carried provider data; remember it for status.
        if (isRecord(state.garmin)) state.garmin.lastStagedAppliedAt = Date.now();
      }
      if (isRecord(state.garmin)) {
        state.garmin.consecutiveFailures = 0;
        state.garmin.lastAutoSuccessAt = Date.now();
        state.garmin.nextAutoSyncAt = null;
        state.garmin.lastError = null;
      }
      const reconciled = reconcilePendingExpectations(state, { now: Date.now(), synced: true });
      state.garmin = sanitizeGarminState(state.garmin, { preserveConnection: true });
      try { if (typeof saveState === 'function') await saveState(true); } catch { /* surface saved by sync */ }
      await schedulePendingRetry(state, saveState, { now: Date.now(), registerTimer: scheduleTimer });
      if (typeof document !== 'undefined') {
        try { document.dispatchEvent(new CustomEvent('app:garmin-synced', { detail: { reason, ok: true } })); } catch { /* non-browser */ }
      }
      return { ok: true, applied: staged?.applied === true, result, pending: reconciled.pending.length };
    } catch (error) {
      const code = String(error?.code || error?.message || 'sync-failed').slice(0, 64) || 'sync-failed';
      if (isRecord(state.garmin)) {
        state.garmin.consecutiveFailures = Math.min(99, (Number(state.garmin.consecutiveFailures) || 0) + 1);
        state.garmin.lastError = code;
        state.garmin.nextAutoSyncAt = Date.now() + backoffDelayForFailure(code, state.garmin.consecutiveFailures, { reason });
      }
      try { if (typeof saveState === 'function') await saveState(true); } catch { /* keep in memory */ }
      await schedulePendingRetry(state, saveState, { now: Date.now(), registerTimer: scheduleTimer });
      if (typeof document !== 'undefined') {
        try { document.dispatchEvent(new CustomEvent('app:garmin-synced', { detail: { reason, ok: false, code } })); } catch { /* non-browser */ }
      }
      return { ok: false, code, error: code };
    } finally {
      _inflight = null;
      if (typeof onStateChange === 'function') { try { onStateChange({ syncing: false, reason }); } catch { /* best effort */ } }
    }
  })();
  return _inflight;
}

/** Called by Settings when a relevant Garmin/health surface opens. */
export function notifyGarminSurfaceOpened(getState, saveState, { onStateChange = null } = {}) {
  _surfaceEntryCount += 1;
  return autoSyncGarmin(getState, saveState, { reason: 'surface', maxDownloads: 10, onStateChange });
}

export function initGarminAutoSync({ getState, saveState, onStateChange = null }) {
  if (_runtime || typeof document === 'undefined' || typeof window === 'undefined') return _runtime;
  const scheduleTimer = (delayMs) => {
    if (_retryTimer && typeof clearTimeout === 'function') clearTimeout(_retryTimer);
    if (typeof setTimeout !== 'function') return;
    _retryTimer = setTimeout(() => {
      _retryTimer = null;
      void autoSyncGarmin(getState, saveState, {
        reason: 'post-workout', forced: true, maxDownloads: 10, onStateChange, scheduleTimer,
      });
    }, Math.max(1000, Math.min(delayMs, 60 * 60 * 1000)));
  };
  const run = (reason, options = {}) => autoSyncGarmin(getState, saveState, {
    reason, maxDownloads: 10, onStateChange, scheduleTimer, ...options,
  });
  const onForeground = () => { void run('foreground'); };
  const onOnline = () => { void run('online'); };
  const onVisibility = () => {
    if (visibleNow()) void run('foreground');
    else if (moduleEnabled(getState?.(), 'health')
      && isGarminBridgeAvailable() && getState?.()?.garmin?.configured === true) {
      void scheduleGarminNativeSync('background', 60_000).catch(() => {});
    }
  };
  const onFinished = (event) => {
    const state = getState?.();
    if (!state) return;
    if (!moduleEnabled(state, 'health')) return;
    const detail = event?.detail || {};
    const recorded = recordPendingFromFinish(state, detail, { now: Date.now() });
    const work = Promise.resolve(saveState?.(true)).then(() => {
      if (recorded.ok) {
        return autoSyncGarmin(getState, saveState, {
          reason: 'post-workout', forced: true, maxDownloads: 10, onStateChange,
          scheduleTimer: (delay) => scheduleTimer(delay),
        });
      }
      return null;
    }).catch(() => null);
    _runtime.lastFinishWork = work;
  };
  document.addEventListener('app:foreground', onForeground);
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('session:finished', onFinished);
  window.addEventListener('online', onOnline);
  window.addEventListener('pageshow', onForeground);
  _runtime = {
    run,
    dispose() {
      document.removeEventListener('app:foreground', onForeground);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('session:finished', onFinished);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pageshow', onForeground);
      if (_retryTimer && typeof clearTimeout === 'function') clearTimeout(_retryTimer);
      _retryTimer = null;
      _runtime = null;
    },
    lastFinishWork: null,
  };
  return _runtime;
}

/** Cold-start / settings-surface helper used outside the initialized runtime. */
export async function maybeAutoSyncGarmin(getState, saveState, options = {}) {
  return autoSyncGarmin(getState, saveState, options);
}

export { getGarminNativeSyncStatus };
