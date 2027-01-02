// ==========================================
// TIMERS: REST TIMER + SESSION DURATION
// ==========================================
import { icon } from './ui/icons.js';
import { hapticRestDone } from './haptics.js';
import { DEFAULT_REST_TIERS, recommendedRestFor as recommendedRestForTiers, resolveRestDuration } from './workout/rest-duration.js';

// Session duration timer — canonical active/paused state.
let workoutStartTime = null;
let workoutTimerInt = null;
let workoutSessionKey = null;
let workoutPaused = false;        // manual pause; never auto-resumed
let workoutPausedAt = 0;          // epoch ms when the current pause began
let workoutPausedAccumMs = 0;     // completed pauses in this workout
const WORKOUT_START_KEY = 'hybrid_workoutStartTime';
const WORKOUT_SESSION_KEY = 'hybrid_workoutSessionKey';
const WORKOUT_PAUSE_KEY = 'hybrid_workoutPause_v1';

// Rest timer
let restTimerInt = null;
let _restDuration = 90;       // module-level baseline duration in seconds
let _restRemaining = 90;      // current countdown remaining
let _restTotalDuration = 90;  // total for progress bar calculation

// The countdown is mirrored to localStorage as an ABSOLUTE end time, so a
// reload (or an Android WebView killed in the background) resumes the same
// rest instead of silently losing it. Only state transitions write; the 250ms
// tick never touches storage.
export const REST_TIMER_STORAGE_KEY = 'hybrid_restTimer_v1';
const REST_TIMER_MAX_AGE_MS = 2 * 60 * 60 * 1000;

// ==========================================
// EXERCISE-TYPE REST PRESCRIPTION
// ==========================================
// Rest need scales with how systemically taxing a lift is, not with a single
// global default. Evidence (Schoenfeld 2016; Grgic 2017 meta-analysis; de Salles
// 2009 review) supports ~3 min between heavy multi-joint sets for strength and
// hypertrophy, ~2 min for secondary/assistance compounds, and ~60–90 s for
// single-joint isolation work (which recovers far faster). We classify by name
// and fall back to the user's configured default for anything unrecognised.
// Tier defaults (seconds), tunable from Settings (settings.restPeriods). Pushed
// in via setRestTiers on boot/change so this leaf module needs no state import.
let _restTiers = { ...DEFAULT_REST_TIERS };
let _restTimerEnabled = true;
let _restAlertSound = true;
let _restAlertVolume = 0.4;
let _restOverrides = {};       // { liftName: seconds } — remembered ± adjustments
let _currentLift = null;       // exercise whose rest is currently running
let _currentWorking = false;   // is that set a working set (override-eligible)?
let _onOverridesChange = null; // persistence callback (app layer owns the save)
let _restPaused = false;       // countdown deliberately held by the athlete
let _restDockFrame = null;     // one layout correction per tick/resize
let _restId = null;            // in-memory identity mirrored to the native alarm
let _restSessionKey = null;    // workoutSessionKey that owns this rest
let _restNextText = '';        // presentation-only next-set line, owned by workout.js
let _restSource = null;        // exact completed set that started this rest (C4)
let _restSourceRow = null;     // in-memory row identity, never part of the snapshot
let _restEndsAt = 0;           // canonical absolute rest end (ms); 0 while paused/idle
let _restPausedByWorkout = false; // held by the workout pause, not a manual rest pause
const _restStateListeners = new Set();

// Ongoing native workout notification context, supplied by workout.js. The
// timer module owns rest state + the workout clock; it mirrors a bounded
// snapshot to Android but never accepts native state as a timer authority.
const WORKOUT_LIVE_CONFIG_KEY = 'hybrid_workout_notification_prefs_v1';
const WORKOUT_LIVE_EVENT_SEQ_KEY = 'hybrid_workoutLiveEventSeq';
let _liveConfig = { enabled: true, sound: true, visibility: 'private' };
let _liveContext = { title: 'Workout', setsDone: 0, setsTotal: 0, nextText: '' };
let _liveConfigLoaded = false;

/** @param {any} source */
function _sanitizeRestSource(source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
  const weekKey = source.weekKey == null ? '' : String(source.weekKey);
  const day = source.day == null ? '' : String(source.day);
  const liftName = source.liftName == null ? '' : String(source.liftName);
  const setIndex = Number(source.setIndex);
  const setCount = Number(source.setCount);
  const signature = typeof source.signature === 'string' ? source.signature : '';
  if (!weekKey || weekKey.length > 200 || !/^(sun|mon|tue|wed|thu|fri|sat)$/.test(day)
    || !liftName || liftName.length > 500 || !Number.isInteger(setIndex) || setIndex < 0 || setIndex > 1000
    || !Number.isInteger(setCount) || setCount <= setIndex || !signature || signature.length > 512) {
    return null;
  }
  return { weekKey, day, liftName, setIndex, setCount, signature };
}

/** @param {'start'|'restore'|'complete'|'dismiss'} reason */
function _notifyRestTimerChange(reason) {
  for (const listener of [..._restStateListeners]) {
    try { listener(reason); } catch (_) { /* UI must not break the timer */ }
  }
}

/**
 * Observe rest state transitions for the dock's optional rating control. The
 * listener receives 'start', 'restore', 'complete' or 'dismiss'.
 * @param {(reason: string) => void} listener
 * @returns {() => void}
 */
export function subscribeRestTimer(listener) {
  if (typeof listener !== 'function') return () => {};
  _restStateListeners.add(listener);
  return () => _restStateListeners.delete(listener);
}

/** The rest's exact rating target with its owning workout session, or null. */
export function getRestSource() {
  if (!_restSource || !_restSessionKey) return null;
  return { ..._restSource, sessionKey: _restSessionKey, row: _restSourceRow };
}

/**
 * Rebind the in-memory row identity of the active rest's rating source after a
 * committed-state rollback rebuilt appState from its stored snapshot. A row
 * whose signature/count no longer matches stays detached so the rating control
 * still fails closed on a real structural change; the signature validation in
 * rest-rating-ui remains the authority.
 */
export function rebindRestSourceRow(state) {
  if (!_restSource || !_restSessionKey) return false;
  const sets = state?.weeks?.[_restSource.weekKey]?.lifts?.[_restSource.day]?.[_restSource.liftName];
  const row = Array.isArray(sets) ? sets[_restSource.setIndex] : null;
  if (!row) return false;
  if (Array.isArray(sets) && sets.length !== _restSource.setCount) return false;
  _restSourceRow = row;
  return true;
}

/** Retire a stale rating source without moving the countdown or native alarm. */
export function invalidateRestSource() {
  if (!_restSource) return;
  _restSource = null;
  _restSourceRow = null;
  const storage = _restStorage();
  if (!storage) return;
  try {
    const saved = JSON.parse(storage.getItem(REST_TIMER_STORAGE_KEY) || 'null');
    if (saved?.id !== _restId || !saved?.source) return;
    saved.source = null;
    storage.setItem(REST_TIMER_STORAGE_KEY, JSON.stringify(saved));
  } catch (_) { /* The in-memory source stays retired if storage is unavailable. */ }
}

export function getRestId() { return _restId; }

/** Re-measure the dock after its content changes (rating control/panel). */
export function refreshRestDockLayout() { _scheduleRestDockLayout(); }

const _clampRest = (v, fallback) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 30 && n <= 600 ? n : fallback;
};

function _newRestId() {
  return `rest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function _restAlertBridge() {
  return typeof window !== 'undefined' ? window.HybridNotifyBridge : null;
}

function _supportsRestAlerts() {
  const bridge = _restAlertBridge();
  return !!bridge && typeof bridge.syncRestAlert === 'function';
}

/**
 * Mirror the authoritative foreground rest to Android. The native side never
 * resolves a duration; it only schedules the absolute end time supplied here.
 */
function _loadLiveConfig() {
  if (_liveConfigLoaded) return _liveConfig;
  _liveConfigLoaded = true;
  const storage = _restStorage();
  if (!storage) return _liveConfig;
  try {
    const saved = JSON.parse(storage.getItem(WORKOUT_LIVE_CONFIG_KEY) || 'null');
    if (saved && saved.v === 1) {
      _liveConfig = {
        enabled: saved.enabled !== false,
        sound: saved.sound !== false,
        visibility: ['public', 'private', 'secret'].includes(saved.visibility) ? saved.visibility : 'private',
      };
    }
  } catch (_) { /* default config wins */ }
  return _liveConfig;
}

/** Notification preferences (Settings → Notifications). */
export function setWorkoutLiveConfig(patch = {}) {
  _loadLiveConfig();
  if (typeof patch.enabled === 'boolean') _liveConfig.enabled = patch.enabled;
  if (typeof patch.sound === 'boolean') _liveConfig.sound = patch.sound;
  if (patch.visibility === 'public' || patch.visibility === 'private' || patch.visibility === 'secret') {
    _liveConfig.visibility = patch.visibility;
  }
  const storage = _restStorage();
  if (storage) {
    try { storage.setItem(WORKOUT_LIVE_CONFIG_KEY, JSON.stringify({ v: 1, ..._liveConfig })); } catch (_) { /* best effort */ }
  }
  _syncWorkoutLiveNotification();
  return { ..._liveConfig };
}

export function getWorkoutLiveConfig() { return { ..._loadLiveConfig() }; }

/** Latest workout identity/count/next-set context from the cockpit. */
export function setLiveWorkoutContext(patch = {}) {
  if (!patch || typeof patch !== 'object') return;
  if (typeof patch.title === 'string') _liveContext.title = patch.title.trim().slice(0, 120) || 'Workout';
  if (Number.isFinite(Number(patch.setsDone))) _liveContext.setsDone = Math.max(0, Math.min(1000, Math.round(Number(patch.setsDone))));
  if (Number.isFinite(Number(patch.setsTotal))) _liveContext.setsTotal = Math.max(0, Math.min(1000, Math.round(Number(patch.setsTotal))));
  if (typeof patch.nextText === 'string') _liveContext.nextText = patch.nextText.trim().slice(0, 160);
  _syncWorkoutLiveNotification();
}

function _restEndsAtMs() {
  if (!_restId || !_restTimerEnabled) return 0;
  if (_restPaused) return Date.now() + Math.max(0, Math.round(_restRemaining)) * 1000;
  return _restEndsAt > 0 ? _restEndsAt : Date.now() + Math.max(0, Math.round(_restRemaining)) * 1000;
}

function _restLive() {
  if (!_restId || !_restTimerEnabled) return false;
  const timerBar = typeof document !== 'undefined' ? document.getElementById('cockpitTimerBar') : null;
  if (timerBar?.classList?.contains?.('rest-done')) return false;
  return _restPaused ? _restRemaining > 0 : _restRemaining > 0;
}

/**
 * Mirror the active workout / running rest to the native ongoing notification.
 * The system chronometer is driven by absolute startedAt/endsAt timestamps, so
 * display accuracy does not depend on JavaScript continuing to run.
 */
function _syncWorkoutLiveNotification() {
  const bridge = _restAlertBridge();
  if (!bridge || typeof bridge.syncWorkoutNotification !== 'function') return;
  _loadLiveConfig();
  try {
    const now = Date.now();
    const timerActive = !!workoutStartTime && Number.isFinite(workoutStartTime)
      && now - workoutStartTime >= -5000 && now - workoutStartTime <= MAX_SESSION_MS;
    const restLive = _restLive();
    if (!_liveConfig.enabled || (!timerActive && !restLive)) {
      bridge.syncWorkoutNotification(JSON.stringify({ v: 1, enabled: false }));
      return;
    }
    const breakdown = getWorkoutDurationBreakdown();
    const rest = restLive ? {
      id: _restId,
      lift: String(_currentLift || '').slice(0, 120),
      setNumber: _restSource ? Number(_restSource.setIndex) + 1 : 0,
      setTotal: _restSource ? Number(_restSource.setCount) || 0 : 0,
      endsAt: _restEndsAtMs(),
      totalSec: Math.max(30, Math.min(600, Math.round(_restTotalDuration) || 30)),
      remainingSec: Math.max(0, Math.min(600, Math.round(_restRemaining) || 0)),
      paused: _restPaused,
      pausedByWorkout: _restPausedByWorkout,
      silent: !_restAlertSound,
    } : null;
    bridge.syncWorkoutNotification(JSON.stringify({
      v: 1,
      enabled: true,
      sessionKey: String(workoutSessionKey || _restSessionKey || ''),
      workoutTitle: String(_liveContext.title || 'Workout').slice(0, 120),
      // Native chronometer display start is adjusted for completed pauses so
      // it shows ACTIVE workout time; the original wall start stays in JS.
      startedAt: timerActive ? (workoutPaused ? 0 : Math.max(0, now - breakdown.activeMs)) : 0,
      paused: !!workoutPaused,
      pausedAt: workoutPaused ? workoutPausedAt : 0,
      pausedMs: Math.round(breakdown.pausedMs || 0),
      activeMs: Math.round(breakdown.activeMs || 0),
      setsDone: _liveContext.setsDone,
      setsTotal: _liveContext.setsTotal,
      nextText: _liveContext.nextText,
      sound: _liveConfig.sound && _restAlertSound,
      visibility: _liveConfig.visibility,
      rest,
    }));
  } catch (_) { /* foreground timer remains authoritative */ }
}

function _syncRestAlert() {
  _syncWorkoutLiveNotification();
  const bridge = _restAlertBridge();
  if (!bridge || typeof bridge.syncRestAlert !== 'function') return;
  if (!_restId || !_restTimerEnabled) return;
  try {
    bridge.syncRestAlert(JSON.stringify({
      v: 1,
      id: _restId,
      endsAt: _restEndsAtMs(),
      totalSec: Math.max(30, Math.min(600, Math.round(_restTotalDuration) || 30)),
      remainingSec: Math.max(0, Math.min(600, Math.round(_restRemaining) || 0)),
      paused: _restPaused,
      silent: !_restAlertSound,
    }));
    // Ask once for the Android 13 notification permission. A denial is stored
    // natively; the Timer alerts row remains the recovery path.
    if (typeof bridge.restAlertPermissionState === 'function'
      && typeof bridge.requestRestAlertPermissions === 'function') {
      const state = bridge.restAlertPermissionState();
      const parsed = typeof state === 'string' ? JSON.parse(state) : state;
      if (parsed?.notifications !== 'granted' && parsed?.asked !== true) {
        bridge.requestRestAlertPermissions();
      }
    }
  } catch (_) { /* older bridge / revoked permission: foreground timer wins */ }
}

function _cancelRestAlert() {
  const bridge = _restAlertBridge();
  if (bridge && typeof bridge.cancelRestAlert === 'function') {
    try { bridge.cancelRestAlert(); } catch (_) { /* foreground timer wins */ }
  }
  _syncWorkoutLiveNotification();
}

/**
 * Apply ordered actions delivered by the native notification receiver. JS is
 * still the timer authority: an event is applied once (deduplicated by seq)
 * and only when it names the rest currently owned by this session.
 */
function _applyNativeWorkoutEvent(event) {
  if (!event || typeof event !== 'object') return;
  const seq = Number(event.seq);
  if (!Number.isFinite(seq) || seq <= 0) return;
  const storage = _restStorage();
  let lastSeq = 0;
  try { lastSeq = parseInt(storage?.getItem(WORKOUT_LIVE_EVENT_SEQ_KEY) || '0', 10) || 0; } catch (_) { lastSeq = 0; }
  if (seq <= lastSeq) return;
  try { storage?.setItem(WORKOUT_LIVE_EVENT_SEQ_KEY, String(seq)); } catch (_) { /* best effort */ }
  // Native receiver event names (kept as constants so they are not mistaken
  // for in-app tap intents by the navigation registry audit).
  const NATIVE_ADD = 'rest-add';
  const NATIVE_SKIP = 'rest-skip';
  const NATIVE_WORKOUT_PAUSE = 'workout-pause';
  const NATIVE_WORKOUT_RESUME = 'workout-resume';
  const action = String(event.action || '');
  const eventAt = Number.isFinite(Number(event.at)) && Number(event.at) > 0 ? Number(event.at) : Date.now();
  if (action === NATIVE_WORKOUT_PAUSE) {
    pauseWorkoutTimer(null, eventAt);
    return;
  }
  if (action === NATIVE_WORKOUT_RESUME) {
    resumeWorkoutTimer(null, eventAt);
    return;
  }
  const restId = event.restId == null ? '' : String(event.restId);
  if (!restId || restId !== _restId) return;
  if (action === NATIVE_ADD) {
    adjustRestDuration(Number.isFinite(Number(event.delta)) ? Number(event.delta) : 30);
  } else if (action === NATIVE_SKIP) {
    dismissRestTimer();
  }
}

function consumeNativeWorkoutEvents() {
  const bridge = _restAlertBridge();
  if (!bridge || typeof bridge.consumeWorkoutNotificationEvents !== 'function') return;
  try {
    const storage = _restStorage();
    let lastSeq = 0;
    try { lastSeq = parseInt(storage?.getItem(WORKOUT_LIVE_EVENT_SEQ_KEY) || '0', 10) || 0; } catch (_) { lastSeq = 0; }
    const raw = bridge.consumeWorkoutNotificationEvents(lastSeq);
    const events = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw;
    if (!Array.isArray(events)) return;
    events
      .slice()
      .sort((a, b) => Number(a?.seq || 0) - Number(b?.seq || 0))
      .forEach(_applyNativeWorkoutEvent);
  } catch (_) { /* foreground timer remains authoritative */ }
}

let _liveNotificationsReady = false;

export function initWorkoutLiveNotifications() {
  _loadLiveConfig();
  // Bootstrap calls this only after checkActiveTimerOnLoad/restoreRestTimer, so
  // an early cold-start foreground event can never cancel the restored timer or
  // consume an ordered native action before the rest it names exists.
  _liveNotificationsReady = true;
  consumeNativeWorkoutEvents();
  _syncWorkoutLiveNotification();
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('hybrid:rest-action', (event) => {
    if (_liveNotificationsReady) _applyNativeWorkoutEvent(event?.detail);
  });
  window.addEventListener('app:foreground', () => {
    if (!_liveNotificationsReady) return;
    consumeNativeWorkoutEvents();
    _syncWorkoutLiveNotification();
  });
  window.addEventListener('hybrid:open-workout', () => {
    try { document.dispatchEvent(new CustomEvent('hybrid:open-workout')); } catch (_) { /* best effort */ }
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && _liveNotificationsReady) {
        consumeNativeWorkoutEvents();
        _syncWorkoutLiveNotification();
      }
    });
  }
}

/** The visible status is also the polite state announcement. */
function _syncRestStatus() {
  const label = document.getElementById('restTimerStatus');
  const timerBar = document.getElementById('cockpitTimerBar');
  if (!label) return;
  const active = !!timerBar?.classList?.contains?.('active');
  const next = !active ? 'Rest'
    : timerBar.classList.contains('rest-done') ? 'Rest complete'
      : _restPaused ? 'Paused' : 'Rest';
  if (label.textContent !== next) label.textContent = next;
}

/**
 * The next-set line is presentation only. workout.js reads the row its own
 * `refreshNextSetState` already marked and passes the already-rendered name,
 * set label and values here; the timer never resolves a prescription.
 * @param {string} text
 */
export function setRestNextSetContext(text) {
  const next = String(text || '').trim();
  if (next === _restNextText) return;
  _restNextText = next;
  _paintRestNextSetContext();
}

function _paintRestNextSetContext() {
  const node = document.getElementById('restTimerNext');
  if (!node) return;
  const active = !!document.getElementById('cockpitTimerBar')?.classList.contains('active');
  // The row belongs to the current workout, not to a rest that is no longer
  // present. Keep the stored text for a restored/next rest, but clear the DOM
  // whenever the dock is closed.
  node.textContent = active ? _restNextText : '';
  node.hidden = !active || !_restNextText;
  if (active) _scheduleRestDockLayout();
}

/**
 * Reserve the dock's measured height in the workout scroller. The dock is fixed
 * above the nav, so without this the last row can never be scrolled clear of it.
 */
function _syncRestDockClearance() {
  const timerBar = document.getElementById('cockpitTimerBar');
  const view = document.getElementById('view-workout');
  if (!timerBar || !view) return;
  if (!timerBar.classList.contains('active')) {
    view.classList.remove('rest-dock-open');
    view.style?.removeProperty?.('--rest-dock-clearance');
    return;
  }
  const height = Math.ceil(timerBar.getBoundingClientRect?.().height || 0);
  if (height <= 0) return;
  view.classList.add('rest-dock-open');
  view.style?.setProperty?.('--rest-dock-clearance', `${height + 8}px`);
}

/** Measure once after layout, then ask the cockpit to reveal the next row. */
function _scheduleRestDockLayout() {
  if (typeof requestAnimationFrame !== 'function') {
    _syncRestDockClearance();
    return;
  }
  if (_restDockFrame != null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(_restDockFrame);
  }
  _restDockFrame = requestAnimationFrame(() => {
    _restDockFrame = null;
    _syncRestDockClearance();
    try {
      document.dispatchEvent(new CustomEvent('rest-dock:change'));
    } catch (_) { /* CustomEvent absent in non-DOM checks */ }
  });
}

const _onRestViewportChange = () => {
  if (document.getElementById('cockpitTimerBar')?.classList?.contains?.('active')) {
    _scheduleRestDockLayout();
  }
};
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('resize', _onRestViewportChange, { passive: true });
  window.visualViewport?.addEventListener?.('resize', _onRestViewportChange, { passive: true });
}

export function setRestTiers(t) {
  if (!t || typeof t !== 'object') return;
  const warmup = parseInt(t.warmup, 10);
  _restTiers = {
    warmup: Number.isFinite(warmup) && warmup >= 0 && warmup <= 600 ? warmup : _restTiers.warmup,
    compound:  _clampRest(t.compound,  _restTiers.compound),
    accessory: _clampRest(t.accessory, _restTiers.accessory),
    isolation: _clampRest(t.isolation, _restTiers.isolation),
  };
}
export function getRestTiers() { return { ..._restTiers }; }
export function setRestTimerEnabled(b) {
  _restTimerEnabled = b !== false;
  if (!_restTimerEnabled) _cancelRestAlert();
  else _syncRestAlert();
}
export function setRestAlertConfig({ sound, volume } = {}) {
  if (typeof sound === 'boolean') _restAlertSound = sound;
  const v = Number(volume);
  if (Number.isFinite(v)) _restAlertVolume = Math.max(0, Math.min(1, v));
  _syncRestAlert();
}
export function setRestOverrides(o) { _restOverrides = (o && typeof o === 'object') ? { ...o } : {}; }
export function initRestPersistence(cb) { _onOverridesChange = typeof cb === 'function' ? cb : null; }

// Recommended rest (seconds) for a lift by name, or null if unrecognised.
// The classification itself lives in the pure resolver so the circuit model can
// compute a group duration without importing this DOM-aware module.
export function recommendedRestFor(liftName) {
  return recommendedRestForTiers(liftName, _restTiers);
}

// ==========================================
// REST TIMER
// ==========================================
export function moveRestTimerToActiveExercise() {
  const timerBar = document.getElementById('cockpitTimerBar');
  if (!timerBar) return;
  // The pill is deliberately GLOBAL: it sits above the bottom nav so it stays
  // reachable while the session scrolls. Moving it into the active card made it
  // vanish as soon as that card collapsed, which is exactly when the athlete is
  // waiting for the next set.
  const view = document.getElementById('view-workout');
  if (view && timerBar.parentNode !== view) view.appendChild(timerBar);
}

function playRestDoneBeep() {
  if (!_restAlertSound || _restAlertVolume <= 0) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.18, 0.36].forEach(offset => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(_restAlertVolume, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.14);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.15);
    });
  } catch(e) { /* Web Audio not supported */ }
}

function _restStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch (_) {
    return null;
  }
}

function _persistRestTimer() {
  const storage = _restStorage();
  if (!storage) return;
  try {
    const now = Date.now();
    storage.setItem(REST_TIMER_STORAGE_KEY, JSON.stringify({
      v: 1,
      id: _restId,
      lift: _currentLift,
      working: _currentWorking,
      duration: _restDuration,
      total: _restTotalDuration,
      paused: _restPaused,
      pausedByWorkout: _restPausedByWorkout,
      sessionKey: _restSessionKey,
      source: _restSource ? { ..._restSource } : null,
      remaining: Math.max(0, Math.round(_restRemaining)),
      endsAt: _restPaused ? null : (_restEndsAt > 0 ? _restEndsAt : now + Math.max(0, _restRemaining) * 1000),
      savedAt: now,
    }));
  } catch (_) {
    // Quota / private mode: the countdown still runs in memory.
  }
}

function _clearRestTimerPersistence() {
  const storage = _restStorage();
  if (!storage) return;
  try { storage.removeItem(REST_TIMER_STORAGE_KEY); } catch (_) { /* ignore */ }
}

/** Remove any persisted rest (used by Reset all data). */
export function clearRestTimerPersistence() {
  _clearRestTimerPersistence();
}

/**
 * Read the persisted rest without touching the UI or the in-memory timer. Home
 * uses it to show a running rest while the athlete is on another tab; the
 * cockpit's own renderer keeps owning the bar. Returns null for an expired,
 * stale (>2 h), malformed or finished rest, so nothing ever resurrects at 0:00.
 *
 * @param {{ now?: number }} [options]
 * @returns {{ lift: string, paused: boolean, remaining: number, total: number }|null}
 */
export function readRestSnapshot({ now = Date.now() } = {}) {
  const storage = _restStorage();
  if (!storage) return null;
  let raw;
  try { raw = storage.getItem(REST_TIMER_STORAGE_KEY); } catch (_) { return null; }
  if (!raw) return null;
  let saved;
  try { saved = JSON.parse(raw); } catch (_) { return null; }
  if (!saved || saved.v !== 1) return null;
  const savedAge = now - Number(saved.savedAt || 0);
  if (!Number.isFinite(savedAge) || savedAge > REST_TIMER_MAX_AGE_MS) return null;
  const remaining = saved.paused
    ? Number(saved.remaining)
    : Math.round((Number(saved.endsAt) - now) / 1000);
  if (!Number.isFinite(remaining) || remaining <= 0) return null;
  return {
    lift: String(saved.lift || ''),
    paused: !!saved.paused,
    remaining: Math.max(0, Math.round(remaining)),
    total: Number(saved.total) || 0,
    sessionKey: typeof saved.sessionKey === 'string' ? saved.sessionKey : '',
  };
}

function _updateRestTimerDisplay(remaining, total) {
  const clockDisplay = document.getElementById('cockpitTimerClock');
  const progressFill = document.getElementById('restProgressFill');
  const timerBar = document.getElementById('cockpitTimerBar');

  const m = Math.floor(remaining / 60);
  const s = (remaining % 60).toString().padStart(2, '0');
  if (clockDisplay) {
    clockDisplay.textContent = m + ':' + s;
    const totalM = Math.floor(Math.max(0, Number(total) || 0) / 60);
    const totalS = String(Math.max(0, Math.round(Number(total) || 0)) % 60).padStart(2, '0');
    clockDisplay.setAttribute('aria-label', `Rest ${m}:${s} remaining of ${totalM}:${totalS}`);
  }

  // Home shows the same rest while the athlete is on another tab. One clock:
  // the cockpit's interval drives it rather than a second timer.
  const homeClock = document.getElementById('homeRestPillClock');
  if (homeClock) homeClock.textContent = m + ':' + s;

  if (progressFill) {
    const pct = total > 0 ? (remaining / total) * 100 : 100;
    progressFill.style.width = pct + '%';
    const track = progressFill.parentElement;
    if (track) {
      track.setAttribute('role', 'progressbar');
      track.setAttribute('aria-label', 'Rest remaining');
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', String(Math.max(0, Math.round(Number(total) || 0))));
      track.setAttribute('aria-valuenow', String(Math.max(0, Math.round(remaining))));
    }
  }

  if (timerBar) {
    timerBar.classList.toggle('rest-warning', remaining <= 10 && remaining > 0);
    timerBar.classList.remove('rest-done');
  }
}

/**
 * One truthful completed state for interval expiry, a manual reduction to
 * zero, and any restored timer that has run out. The native mirror is only
 * cancelled when the foreground owns the completion; a hidden page leaves the
 * scheduled native alarm in place.
 */
function _markRestComplete({ cancelNative = true } = {}) {
  clearInterval(restTimerInt);
  restTimerInt = null;
  _restPaused = false;
  _restPausedByWorkout = false;
  _restRemaining = 0;
  _restEndsAt = 0;
  _clearRestTimerPersistence();
  if (cancelNative) _cancelRestAlert();
  const timerBar = document.getElementById('cockpitTimerBar');
  if (timerBar) {
    timerBar.classList.remove('rest-warning');
    timerBar.classList.add('rest-done');
    // The completed state reuses the existing dismiss action: the old Pause
    // control refused to pause 0:00 but still looked actionable.
    _syncRestPauseUi();
    _scheduleRestDockLayout();
  }
  // A rest that finished while the athlete was on Home must not leave a pill
  // promising a rest that is over.
  const homePill = document.getElementById('homeRestPill');
  if (homePill) homePill.hidden = true;
  _notifyRestTimerChange('complete');
}

function _startRestCountdown() {
  const now = Date.now();
  if (_restEndsAt <= 0) _restEndsAt = now + Math.max(0, _restRemaining) * 1000;
  const endsAt = _restEndsAt;

  clearInterval(restTimerInt);
  restTimerInt = setInterval(() => {
    const remaining = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
    _restRemaining = remaining;
    _updateRestTimerDisplay(remaining, _restTotalDuration);

    if (remaining <= 0) {
      playRestDoneBeep();
      hapticRestDone();
      // Native alarms own background delivery. The legacy direct call remains
      // only for older APKs without the rest-alert bridge.
      if (typeof document !== 'undefined' && document.hidden) {
        if (!_supportsRestAlerts()) {
          try {
            window.HybridHealthBridge?.notifyRestComplete?.('Rest complete', 'Time for your next set 💪');
          } catch (_) { /* bridge absent */ }
        }
      }
      // Foreground expiry: the UX4 dock owns the state, so clear any pending
      // native mirror instead of allowing a duplicate system notification.
      _markRestComplete({ cancelNative: !(typeof document !== 'undefined' && document.hidden) });
    }
  }, 250);
}

// liftName: the exercise name string (e.g. "Back Squat")
// setRpe:   optional numeric RPE of the completed set
// setType:  optional set type char — 'W' = warmup, 'F' = AMRAP, '' = working set
// durationOverride: a circuit's governing duration, already resolved across the
//   group. Undefined keeps the single-set precedence path unchanged.
// source:        optional exact completed set identity for the C4 rating control.
export function triggerRestTimerEngine(liftName, setRpe, setType, planRestSec = null, setRestSec = null, durationOverride = null, sessionKey = null, source = null) {
  if (!_restTimerEnabled) return; // auto rest timer turned off in Settings

  _currentLift = liftName || null;
  // The workout identity, not the weekday label, owns the rest. Callers pass
  // the existing workoutSessionKey; legacy calls/tests leave it absent.
  _restSessionKey = sessionKey ? String(sessionKey) : null;
  _restSource = _sanitizeRestSource(source);
  _restSourceRow = _restSource ? source.row : null;
  _currentWorking = (setType !== 'W' && setType !== 'F');

  const duration = durationOverride != null
    ? Math.max(0, Math.round(Number(durationOverride) || 0))
    : resolveRestDuration({
      liftName,
      setRpe,
      setType,
      planRestSec,
      setRestSec,
      restTiers: _restTiers,
      restOverrides: _restOverrides,
    });

  // 0 is the resolver's "no timer" sentinel (explicit per-set 0, a disabled
  // warm-up tier, or a disabled exercise override) — dismiss just as before.
  if (duration <= 0) {
    dismissRestTimer();
    return;
  }

  _restDuration = duration; // last prescribed — used by idle display / dismiss reset
  _restTotalDuration = duration;
  _restRemaining = duration;
  _restEndsAt = Date.now() + duration * 1000;

  const timerBar = document.getElementById('cockpitTimerBar');
  if (timerBar) {
    timerBar.classList.add('active');
    timerBar.classList.remove('rest-warning', 'rest-done');
  }
  // A new rest must never show the previous rest's target while the cockpit
  // refreshes the next row. Clear first; workout.js supplies the new context.
  _restNextText = '';
  _paintRestNextSetContext();

  // A new set's rest always starts running — a pause held over from the last
  // set would silently stop this one from counting down at all.
  _restPaused = false;
  _restPausedByWorkout = false;
  _syncRestPauseUi();

  _updateRestTimerDisplay(duration, duration);
  moveRestTimerToActiveExercise();
  _restId = _newRestId();
  _persistRestTimer();
  _syncRestAlert();
  _startRestCountdown();
  _scheduleRestDockLayout();
  _notifyRestTimerChange('start');
}

/**
 * Reflect the paused/running state on the control. The label doubles AS the
 * control: it previously rendered a decorative "⏸ REST" with no pause behind
 * it, which is a worse lie than having no pause at all.
 */
function _syncRestPauseUi() {
  const button = document.getElementById('restPauseBtn');
  const timerBar = document.getElementById('cockpitTimerBar');
  timerBar?.classList.toggle('rest-paused', _restPaused);
  if (!button) return;
  // At 0:00 the timer is complete, not pausable. Reuse the dock's existing
  // dismiss action so the control still does exactly what its label says.
  if (timerBar?.classList.contains('rest-done')) {
    button.setAttribute('data-action', 'dismiss-rest');
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-label', 'Dismiss rest timer');
    button.title = 'Dismiss rest timer';
    button.textContent = '✓';
    _syncRestStatus();
    return;
  }
  button.setAttribute('data-action', 'rest-pause');
  button.setAttribute('aria-pressed', String(_restPaused));
  button.setAttribute('aria-label', _restPaused ? 'Resume rest timer' : 'Pause rest timer');
  button.title = _restPaused ? 'Resume rest timer' : 'Pause rest timer';
  // The pill has room for one glyph, not a word: the aria-label carries the
  // meaning and the status line names the state in text.
  button.innerHTML = icon(_restPaused ? 'play' : 'pause', { size: 18 });
  _syncRestStatus();
}

/**
 * Hold or resume the countdown. Rest is not always uninterrupted — a machine is
 * taken, someone talks to you — and without this the only options were to watch
 * it run out or dismiss it and lose the prescription.
 *
 * Resuming re-derives from `_restRemaining`, so a pause of any length costs
 * exactly the time it was held and nothing else.
 * @returns {boolean} whether the timer is now paused
 */
export function toggleRestPause() {
  // A paused workout owns the frozen rest; resume the workout first.
  if (workoutPaused) return _restPaused;
  const timerBar = document.getElementById('cockpitTimerBar');
  // Nothing to pause when no rest is running, or when it has already finished —
  // "pausing" a completed timer would show a held countdown at 0:00.
  if (!timerBar || !timerBar.classList.contains('active') || _restRemaining <= 0) return false;

  if (restTimerInt !== null) {
    clearInterval(restTimerInt);
    restTimerInt = null;
    _restRemaining = _restEndsAt > 0
      ? Math.max(0, Math.round((_restEndsAt - Date.now()) / 1000))
      : Math.max(0, _restRemaining);
    _restPaused = true;
    _restEndsAt = 0;
  } else {
    _restPaused = false;
    _restEndsAt = Date.now() + Math.max(0, _restRemaining) * 1000;
    _startRestCountdown();
  }
  _syncRestPauseUi();
  _persistRestTimer();
  _syncRestAlert();
  return _restPaused;
}

export function isRestPaused() { return _restPaused; }

/** Whether the visible rest dock currently owns a rest (running or complete). */
export function isRestTimerActive() {
  return !!document.getElementById('cockpitTimerBar')?.classList.contains('active');
}

/**
 * Whether the active rest belongs to the given workout session. A legacy rest
 * without a stored session key is treated as compatible, so upgrading does not
 * discard a valid running countdown.
 * @param {string|null|undefined} sessionKey
 */
export function restBelongsToSession(sessionKey) {
  if (!_restSessionKey) return false;
  return String(_restSessionKey) === String(sessionKey || '');
}

/** False for legacy snapshots whose workout identity was never recorded. */
export function restHasKnownSession() {
  return !!_restSessionKey;
}

export function adjustRestDuration(delta) {
  // Adjust ONLY the running countdown — never a hidden global baseline (which
  // used to leak one exercise's nudge into every later unrecognised lift).
  // Re-derive the live remaining from the absolute end first so a background
  // gap (or a native +30 event consumed on resume) is never double-counted.
  if (!_restPaused && _restEndsAt > 0) {
    _restRemaining = Math.max(0, Math.round((_restEndsAt - Date.now()) / 1000));
  }
  const newTotal = Math.min(600, Math.max(30, _restTotalDuration + delta));
  _restTotalDuration = newTotal;
  _restDuration = newTotal;
  _restRemaining = Math.min(newTotal, Math.max(0, _restRemaining + delta));
  _restEndsAt = _restPaused ? 0 : Date.now() + _restRemaining * 1000;
  _updateRestTimerDisplay(_restRemaining, _restTotalDuration);
  // Adding time to a completed rest revives it; restore the pause action.
  _syncRestPauseUi();
  if (_restRemaining <= 0) {
    // A manual -15 that reaches zero must produce the same truthful completed
    // state as natural expiry, with no stale native end time left scheduled.
    _markRestComplete();
  } else if (!_restPaused) {
    // `restTimerInt` is null after expiry. Starting only when it was already
    // non-null made +15 restore the completed appearance without a countdown.
    _startRestCountdown();
    _persistRestTimer();
    _syncRestAlert();
  } else {
    _persistRestTimer();
    _syncRestAlert();
  }

  // Remember the adjustment for this exercise (working sets only) so it
  // auto-applies next set and next session.
  if (_currentWorking && _currentLift) {
    _restOverrides[_currentLift] = newTotal;
    if (_onOverridesChange) _onOverridesChange({ ..._restOverrides });
  }
}

export function dismissRestTimer() {
  clearInterval(restTimerInt);
  restTimerInt = null;
  _restId = null;
  _restSessionKey = null;
  _restSource = null;
  _restSourceRow = null;
  _restPaused = false;
  _restPausedByWorkout = false;
  _restEndsAt = 0;
  _clearRestTimerPersistence();
  _restRemaining = _restDuration;
  // Dismissing ends the rest entirely, so a held pause ends with it — otherwise
  // the next set's timer would inherit a "PAUSED" label it never earned.
  _cancelRestAlert();

  const timerBar = document.getElementById('cockpitTimerBar');
  const clockDisplay = document.getElementById('cockpitTimerClock');
  const progressFill = document.getElementById('restProgressFill');

  if (timerBar) {
    timerBar.classList.remove('active', 'rest-warning', 'rest-done');
    const view = document.getElementById('view-workout');
    if (view && timerBar.parentNode !== view) view.appendChild(timerBar);
  }
  if (clockDisplay) {
    const m = Math.floor(_restDuration / 60);
    const s = (_restDuration % 60).toString().padStart(2, '0');
    clockDisplay.textContent = m + ':' + s;
  }
  if (progressFill) progressFill.style.width = '100%';
  _restNextText = '';
  _paintRestNextSetContext();
  _syncRestPauseUi();
  _syncRestDockClearance();
  _notifyRestTimerChange('dismiss');
}

/**
 * Resume the rest that was running when the page last unloaded. The snapshot
 * is an absolute end time, so time spent backgrounded still counts; a paused
 * rest keeps its held remaining. A rest that already elapsed is discarded
 * rather than resurrected at 0:00.
 * @returns {boolean} whether a rest was restored
 */
export function restoreRestTimer() {
  _restSourceRow = null;
  const storage = _restStorage();
  if (!storage) return false;
  let raw = null;
  try { raw = storage.getItem(REST_TIMER_STORAGE_KEY); } catch (_) { return false; }
  if (!raw) return false;

  let saved;
  try { saved = JSON.parse(raw); } catch (_) { _cancelRestAlert(); _clearRestTimerPersistence(); return false; }

  const now = Date.now();
  const savedAt = Number(saved?.savedAt);
  const total = Number(saved?.total);
  const age = now - savedAt;
  if (!saved || saved.v !== 1 || !Number.isFinite(savedAt) || age < 0 ||
      age > REST_TIMER_MAX_AGE_MS || !Number.isFinite(total) || total <= 0 || total > 600) {
    _cancelRestAlert();
    _restId = null;
    _restSource = null;
    _clearRestTimerPersistence();
    return false;
  }

  const paused = saved.paused === true;
  let remaining;
  if (paused) {
    remaining = Math.round(Number(saved.remaining));
  } else {
    const endsAt = Number(saved.endsAt);
    if (!Number.isFinite(endsAt)) { _cancelRestAlert(); _restId = null; _restSource = null; _clearRestTimerPersistence(); return false; }
    // Same rounding as the live tick, so restoring can never show MORE time
    // than the bar showed a moment before the reload.
    remaining = Math.round((endsAt - now) / 1000);
  }
  if (!Number.isFinite(remaining) || remaining <= 0) {
    // The rest finished while the app was closed. There is nothing to wait
    // for, so do not resurrect a countdown at 0:00.
    _cancelRestAlert();
    _restId = null;
    _restSource = null;
    _clearRestTimerPersistence();
    return false;
  }

  const savedId = typeof saved.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(saved.id)
    ? saved.id : _newRestId();
  const duration = Number(saved.duration);
  _restId = savedId;
  _currentLift = typeof saved.lift === 'string' ? saved.lift : null;
  _restSessionKey = typeof saved.sessionKey === 'string' && saved.sessionKey ? saved.sessionKey : null;
  _restSource = _sanitizeRestSource(saved.source);
  _currentWorking = saved.working === true;
  _restDuration = Number.isFinite(duration) && duration > 0 && duration <= 600 ? duration : total;
  _restTotalDuration = total;
  _restRemaining = Math.min(remaining, total);
  _restPaused = paused;
  _restPausedByWorkout = paused && saved.pausedByWorkout === true && workoutPaused;
  _restEndsAt = paused ? 0 : (Number.isFinite(Number(saved.endsAt)) && Number(saved.endsAt) > now
    ? Number(saved.endsAt)
    : now + _restRemaining * 1000);

  const timerBar = document.getElementById('cockpitTimerBar');
  if (timerBar) {
    timerBar.classList.add('active');
    timerBar.classList.remove('rest-warning', 'rest-done');
  }
  _updateRestTimerDisplay(_restRemaining, _restTotalDuration);
  moveRestTimerToActiveExercise();
  _syncRestPauseUi();
  // Never paint a saved next-set line before the app has selected a session and
  // established that it belongs to the restored workout. The cockpit's normal
  // render supplies it once reconciliation succeeds.
  _restNextText = '';
  _paintRestNextSetContext();
  _persistRestTimer();
  _syncRestAlert();
  if (!paused) _startRestCountdown();
  _scheduleRestDockLayout();
  _notifyRestTimerChange('restore');
  return true;
}

/** Freeze a running rest when the whole workout is paused. */
function _freezeRestForWorkoutPause(atMs = Date.now()) {
  if (!_restId) return;
  const timerBar = document.getElementById('cockpitTimerBar');
  if (!timerBar?.classList?.contains?.('active') || timerBar.classList.contains('rest-done')) return;
  if (_restPaused) return; // already manually paused: leave it manual
  clearInterval(restTimerInt);
  restTimerInt = null;
  _restRemaining = _restEndsAt > 0
    ? Math.max(0, Math.round((_restEndsAt - atMs) / 1000))
    : Math.max(0, _restRemaining);
  _restPaused = true;
  _restPausedByWorkout = true;
  _restEndsAt = 0;
  _syncRestPauseUi();
  _persistRestTimer();
  _syncRestAlert();
}

/** Resume only a rest that was frozen by the workout pause (not a manual pause). */
function _resumeRestAfterWorkoutPause(atMs = Date.now()) {
  if (!_restPausedByWorkout) return;
  _restPausedByWorkout = false;
  const timerBar = document.getElementById('cockpitTimerBar');
  if (!_restId || !timerBar?.classList?.contains?.('active') || timerBar.classList.contains('rest-done')) {
    _persistRestTimer();
    return;
  }
  if (_restRemaining <= 0) { _markRestComplete(); return; }
  _restPaused = false;
  _restEndsAt = atMs + Math.max(0, _restRemaining) * 1000;
  const liveRemaining = Math.max(0, Math.round((_restEndsAt - Date.now()) / 1000));
  if (liveRemaining <= 0) {
    _persistRestTimer();
    _markRestComplete();
    return;
  }
  _restRemaining = liveRemaining;
  _syncRestPauseUi();
  _persistRestTimer();
  _syncRestAlert();
  _startRestCountdown();
  _scheduleRestDockLayout();
  _notifyRestTimerChange('restore');
}

function _formatWorkoutClock(seconds) {
  const diff = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(diff / 3600).toString().padStart(2, '0');
  const m = Math.floor((diff % 3600) / 60).toString().padStart(2, '0');
  const s = (diff % 60).toString().padStart(2, '0');
  return h === '00' ? `${m}:${s}` : `${h}:${m}:${s}`;
}

function _paintWorkoutClock() {
  const durationClock = document.getElementById('workoutDurationClock');
  if (!durationClock) return;
  const breakdown = getWorkoutDurationBreakdown();
  durationClock.textContent = _formatWorkoutClock(breakdown.activeSec);
  const pausedActive = document.getElementById('workoutPausedActive');
  if (pausedActive) pausedActive.textContent = _formatWorkoutClock(breakdown.activeSec);
  const pausedDuration = document.getElementById('workoutPausedDuration');
  if (pausedDuration) pausedDuration.textContent = _formatWorkoutClock(breakdown.pausedSec);
}

function _notifyWorkoutPauseChange() {
  try {
    if (typeof document !== 'undefined' && typeof document.dispatchEvent === 'function') {
      document.dispatchEvent(new CustomEvent('workout:pause-changed', {
        detail: { paused: workoutPaused, sessionKey: workoutSessionKey },
      }));
    }
  } catch (_) { /* UI refresh is best-effort */ }
}

/** Restore the active wall start / accumulated pause for this session. */
function _loadWorkoutPauseState(sessionKey) {
  workoutPaused = false;
  workoutPausedAt = 0;
  workoutPausedAccumMs = 0;
  try {
    const storage = _restStorage();
    if (!storage) return;
    const raw = storage.getItem(WORKOUT_PAUSE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    const now = Date.now();
    const start = Number(workoutStartTime);
    const validSession = saved && saved.v === 1 && String(saved.sessionKey || '') === String(sessionKey || '')
      && Number.isFinite(start) && start > 0;
    const pausedMs = Number(saved.pausedMs);
    const pausedAt = Number(saved.pausedAt);
    const wall = Math.max(0, now - start);
    if (!validSession || !Number.isFinite(pausedMs) || pausedMs < 0 || pausedMs > wall ||
        (saved.paused === true && (!Number.isFinite(pausedAt) || pausedAt < start || pausedAt > now + 5000))) {
      storage.removeItem(WORKOUT_PAUSE_KEY);
      return;
    }
    workoutPaused = saved.paused === true;
    workoutPausedAt = workoutPaused ? pausedAt : 0;
    workoutPausedAccumMs = Math.round(pausedMs);
  } catch (_) {
    workoutPaused = false;
    workoutPausedAt = 0;
    workoutPausedAccumMs = 0;
  }
}

function _persistWorkoutPauseState() {
  try {
    const storage = _restStorage();
    if (!storage) return;
    if (!workoutStartTime || !workoutSessionKey) {
      storage.removeItem(WORKOUT_PAUSE_KEY);
      return;
    }
    storage.setItem(WORKOUT_PAUSE_KEY, JSON.stringify({
      v: 1,
      sessionKey: workoutSessionKey,
      paused: workoutPaused,
      pausedAt: workoutPaused ? workoutPausedAt : 0,
      pausedMs: workoutPausedAccumMs,
    }));
  } catch (_) { /* timer still works in memory */ }
}

/**
 * Canonical duration breakdown for the active session:
 * wall elapsed includes pauses; activeMs excludes accumulated + current pause.
 * @param {string|null} [sessionKey]
 */
export function getWorkoutDurationBreakdown(sessionKey = null) {
  const now = Date.now();
  if (sessionKey != null && workoutSessionKey !== String(sessionKey)) {
    return { startedAt: 0, finishedAt: now, pausedMs: 0, activeMs: 0, elapsedMs: 0, activeSec: 0, pausedSec: 0, paused: false, sessionKey: null };
  }
  const wall = workoutStartTime ? Math.max(0, now - workoutStartTime) : 0;
  const pausedNow = workoutPaused && workoutPausedAt > 0 ? Math.max(0, now - workoutPausedAt) : 0;
  const pausedMs = Math.min(wall, workoutPausedAccumMs + pausedNow);
  const activeMs = Math.max(0, wall - pausedMs);
  return {
    startedAt: workoutStartTime || 0,
    finishedAt: now,
    pausedMs,
    activeMs,
    elapsedMs: wall,
    activeSec: Math.floor(activeMs / 1000),
    pausedSec: Math.floor(pausedMs / 1000),
    paused: !!workoutPaused,
    sessionKey: workoutSessionKey,
  };
}

export function isWorkoutPaused(sessionKey = null) {
  if (sessionKey != null && workoutSessionKey !== String(sessionKey)) return false;
  return !!workoutPaused;
}

/** Idempotent pause: freezes active duration + rest, persists for restoration. */
export function pauseWorkoutTimer(sessionKey = null, atMs = Date.now()) {
  if (sessionKey != null && workoutSessionKey !== String(sessionKey)) return false;
  if (!workoutStartTime || workoutPaused) return false;
  const now = Date.now();
  const at = Math.max(workoutStartTime, Math.min(Number.isFinite(Number(atMs)) ? Number(atMs) : now, now + 5000));
  workoutPaused = true;
  workoutPausedAt = at;
  _persistWorkoutPauseState();
  _freezeRestForWorkoutPause(at);
  _paintWorkoutClock();
  _syncWorkoutLiveNotification();
  _notifyWorkoutPauseChange();
  return true;
}

/** Idempotent resume: accumulates paused time and resumes frozen rest if owned. */
export function resumeWorkoutTimer(sessionKey = null, atMs = Date.now()) {
  if (sessionKey != null && workoutSessionKey !== String(sessionKey)) return false;
  if (!workoutStartTime || !workoutPaused) return false;
  const now = Date.now();
  const at = Math.max(workoutPausedAt || workoutStartTime, Math.min(Number.isFinite(Number(atMs)) ? Number(atMs) : now, now + 5000));
  workoutPausedAccumMs += Math.max(0, at - (workoutPausedAt || at));
  workoutPausedAt = 0;
  workoutPaused = false;
  _persistWorkoutPauseState();
  _resumeRestAfterWorkoutPause(at);
  _paintWorkoutClock();
  _syncWorkoutLiveNotification();
  _notifyWorkoutPauseChange();
  return true;
}

// ==========================================
// SESSION DURATION TIMER
// ==========================================
export function startWorkoutTimer(sessionKey = 'legacy') {
  const requested = String(sessionKey || 'legacy');
  if (!workoutStartTime || workoutSessionKey !== requested) {
    workoutStartTime = Date.now();
    workoutSessionKey = requested;
    workoutPaused = false;
    workoutPausedAt = 0;
    workoutPausedAccumMs = 0;
    localStorage.setItem(WORKOUT_START_KEY, workoutStartTime.toString());
    localStorage.setItem(WORKOUT_SESSION_KEY, workoutSessionKey);
    _persistWorkoutPauseState();
    resumeTimerDisplay();
  }
}

export function resumeTimerDisplay() {
  const startBtn = document.getElementById('startWorkoutBtn');
  const durationBar = document.getElementById('workoutDurationBar');
  const durationClock = document.getElementById('workoutDurationClock');

  if (startBtn) startBtn.style.display = 'none';
  if (durationBar) durationBar.classList.add('active');

  clearInterval(workoutTimerInt);
  _paintWorkoutClock();
  // One UI tick paints active time (frozen while paused) and paused duration.
  // Native accuracy does not depend on this interval: Android renders its
  // chronometer from the absolute timestamps in the mirrored snapshot.
  workoutTimerInt = setInterval(_paintWorkoutClock, 1000);
  _syncWorkoutLiveNotification();
}

export function stopAndResetWorkoutTimer(sessionKey = null) {
  if (sessionKey != null && workoutSessionKey !== String(sessionKey)) return false;
  clearInterval(workoutTimerInt);
  workoutTimerInt = null;
  workoutStartTime = null;
  workoutSessionKey = null;
  workoutPaused = false;
  workoutPausedAt = 0;
  workoutPausedAccumMs = 0;
  _restPausedByWorkout = false;
  localStorage.removeItem(WORKOUT_START_KEY);
  localStorage.removeItem(WORKOUT_SESSION_KEY);
  try { _restStorage()?.removeItem(WORKOUT_PAUSE_KEY); } catch (_) { /* best effort */ }

  const startBtn = document.getElementById('startWorkoutBtn');
  const durationBar = document.getElementById('workoutDurationBar');
  const durationClock = document.getElementById('workoutDurationClock');

  if (startBtn) startBtn.style.display = 'block';
  if (durationBar) durationBar.classList.remove('active');
  if (durationClock) durationClock.textContent = '00:00';
  _syncWorkoutLiveNotification();
  return true;
}

// Active workout seconds (excludes manual pauses; 0 if not started).
export function getWorkoutElapsedSeconds(sessionKey = null) {
  return getWorkoutDurationBreakdown(sessionKey).activeSec;
}

export function getWorkoutTimerSessionKey() { return workoutSessionKey; }

// Keep the duration chrome honest when the athlete navigates to another
// workout. The prior clock remains owned by its session until a new one starts,
// but it is never displayed as the new session's elapsed time.
export function bindWorkoutTimerSession(sessionKey) {
  const matches = !!workoutStartTime && workoutSessionKey === String(sessionKey || 'legacy');
  const startBtn = document.getElementById('startWorkoutBtn');
  const durationBar = document.getElementById('workoutDurationBar');
  const durationClock = document.getElementById('workoutDurationClock');
  if (matches) {
    resumeTimerDisplay();
    _notifyWorkoutPauseChange();
    return true;
  }
  if (startBtn) startBtn.style.display = 'block';
  if (durationBar) durationBar.classList.remove('active');
  if (durationClock) durationClock.textContent = '00:00';
  _syncWorkoutLiveNotification();
  return false;
}

// Longest a single gym session can plausibly run. A stored start older than
// this almost certainly belongs to a session the user never tapped "Finish" on,
// so resuming it would inflate the live duration (40-min workout shows an hour+).
const MAX_SESSION_MS = 5 * 60 * 60 * 1000; // 5 hours

export function checkActiveTimerOnLoad(sessionKey = null) {
  const storedTime = localStorage.getItem(WORKOUT_START_KEY);
  if (!storedTime) return;
  const storedSession = localStorage.getItem(WORKOUT_SESSION_KEY);
  const start = parseInt(storedTime, 10);
  const age = Date.now() - start;
  // Discard a stale / never-finished start instead of resuming a runaway timer.
  if (!Number.isFinite(start) || age < 0 || age > MAX_SESSION_MS ||
      (sessionKey != null && storedSession !== String(sessionKey))) {
    localStorage.removeItem(WORKOUT_START_KEY);
    localStorage.removeItem(WORKOUT_SESSION_KEY);
    try { _restStorage()?.removeItem(WORKOUT_PAUSE_KEY); } catch (_) { /* best effort */ }
    workoutStartTime = null;
    workoutSessionKey = null;
    workoutPaused = false;
    workoutPausedAt = 0;
    workoutPausedAccumMs = 0;
    return;
  }
  workoutStartTime = start;
  workoutSessionKey = storedSession || 'legacy';
  _loadWorkoutPauseState(workoutSessionKey);
  resumeTimerDisplay();
  _notifyWorkoutPauseChange();
}
