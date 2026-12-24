// ==========================================
// TRAINING REMINDERS (js/notifications.js)
//
// Daily/weekly/streak/missed reminders. Two delivery backends:
//   • Android WebView → native bridge (window.HybridNotifyBridge). The Web
//     Notifications API is NOT implemented by Android System WebView, so the
//     bridge handles both the POST_NOTIFICATIONS permission and display.
//   • Browser / PWA → Web Notifications API.
//
// NOTE: reminders are still scheduled with setTimeout, which the Android
// WebView freezes while backgrounded (onPause → pauseTimers). So timed
// reminders fire reliably only while the app is foregrounded; true background
// delivery needs native AlarmManager/WorkManager scheduling (follow-up).
// ==========================================

import { computeDashboardModel, computeStreak } from './home/dashboard-model.js';
import { resolveEffectiveDay } from './coaching/effective-day.js';
import { computeHybridScore } from './brain/hybrid-score/hybrid-score.js';
import { projectScore } from './brain/hybrid-score/project.js';
import { buildMorningBriefing, briefingToText } from './brain/morning-briefing.js';
import { buildWeeklyReview, reviewToText } from './brain/weekly-review.js';
import { maybePushFastingNudge } from './fasting/fasting-nudge.js';
import { makeBridgeCallbackId } from './util/bridge-callback-id.js';
import { indexSlotsByDate } from './analytics/weekly-aggregate.js';
import { addDaysISO, localDayKey } from './dates.js';
import { reminderDecision, upcomingTrainingDates } from './notifications/reminder-plan.js';
import { isSlotUsed, markSlot, mergeNativeMorning, REMINDER_SLOTS } from './notifications/budget.js';

let _reminderTimer = null;
let _weeklySummaryTimer = null;
let _streakTimer = null;
let _getState = null;

const WEEK_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

// ── Delivery backend (native bridge vs Web Notifications) ──────────────────────

function _notifyBridge() {
  return (typeof window !== 'undefined' && window.HybridNotifyBridge) || null;
}

function _hasWebNotif() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/**
 * The permission state the Settings screen can show without prompting:
 * 'granted' | 'denied' | 'default' | 'unsupported'.
 */
export function notificationPermissionState() {
  const b = _notifyBridge();
  if (b && typeof b.hasPermission === 'function') {
    try { return b.hasPermission() === true ? 'granted' : 'default'; } catch { return 'default'; }
  }
  if (!_hasWebNotif()) return 'unsupported';
  return Notification.permission || 'default';
}

// Unified permission check across native + web.
export function notificationsGranted() {
  const b = _notifyBridge();
  if (b && typeof b.hasPermission === 'function') {
    try { return b.hasPermission() === true; } catch { return false; }
  }
  if (_hasWebNotif()) return Notification.permission === 'granted';
  return false;
}

/**
 * Native-only status for the background rest alert. Includes the app-level
 * notification permission, the Rest Timer channel importance, exact-alarm
 * access and whether the last schedule had to fall back to an inexact alarm.
 */
export function restAlertPermissionState() {
  const b = _notifyBridge();
  if (!b || typeof b.restAlertPermissionState !== 'function') {
    return { supported: false, notifications: 'unsupported', channel: 'unsupported', exact: 'unsupported', approximate: false, asked: false };
  }
  try {
    const raw = b.restAlertPermissionState();
    const state = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return {
      supported: true,
      notifications: String(state?.notifications || 'unknown'),
      channel: String(state?.channel || 'unknown'),
      exact: String(state?.exact || 'unknown'),
      approximate: state?.approximate === true,
      asked: state?.asked === true,
    };
  } catch (_) {
    return { supported: true, notifications: 'unknown', channel: 'unknown', exact: 'unknown', approximate: false };
  }
}

/** Request whatever the native rest-alert path is missing (permission/settings). */
export function requestRestAlertPermissions() {
  const b = _notifyBridge();
  if (b && typeof b.requestRestAlertPermissions === 'function') {
    try { b.requestRestAlertPermissions(); return Promise.resolve({ requested: true }); }
    catch (_) { /* fall through to the ordinary notification permission */ }
  }
  return requestNotificationPermission();
}

// Unified display. Prefers the native bridge; falls back to the Web API.
function notify(title, body, tag) {
  const b = _notifyBridge();
  if (b && typeof b.showNotification === 'function') {
    try { b.showNotification(title, body, tag); } catch (_) {}
    return;
  }
  if (_hasWebNotif() && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, icon: './icon-512.png', badge: './icon-512.png', tag });
    } catch (_) {}
  }
}

function _armAll() {
  if (!_settings().notificationsEnabled) return;
  _armDailyReminder();
  _armWeeklySummary();
  _armStreakCheck();
}

let _listenersBound = false;

function _program() {
  return (typeof window !== 'undefined' && window._hybridGetProgram?.()) || null;
}

function _nativeLastPromptDate() {
  const b = _notifyBridge();
  try {
    return typeof b?.lastReminderPromptDate === 'function'
      ? String(b.lastReminderPromptDate() || '')
      : '';
  } catch {
    return '';
  }
}

function _noteMorningPrompt(dateISO) {
  const b = _notifyBridge();
  try {
    if (dateISO && typeof b?.noteMorningPrompt === 'function') b.noteMorningPrompt(dateISO);
  } catch { /* the budget still remembers it in JS */ }
}

function _mergeNativePrompt(dateISO) {
  const nativeDate = _nativeLastPromptDate();
  if (dateISO && nativeDate) mergeNativeMorning(dateISO, nativeDate);
}

function _bindListeners() {
  if (_listenersBound || typeof document === 'undefined') return;
  _listenersBound = true;
  const resync = () => {
    if (_settings().notificationsEnabled) rearmReminder();
  };
  // Finishing/discarding/starting a session or moving a day changes which dates
  // deserve an alarm, so the OS schedule follows the app immediately instead of
  // waiting for the next cold start.
  document.addEventListener('app:training-changed', resync);
  document.addEventListener('app:storage-loaded', resync);
  document.addEventListener('session:finished', resync);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') resync();
  });
}

export function initNotifications(getStateFn) {
  _getState = getStateFn;
  _bindListeners();
  // An OS permission grant is not a preference. The athlete may have switched
  // reminders off, so nothing is armed until the stored switch says so (S-F5).
  if (!_getState()?.settings?.notificationsEnabled) return;
  if (!notificationsGranted()) return;
  // The Android alarm fires outside JS; its delivered date still occupies the
  // morning slot, so opening the app after 07:30 cannot add a second prompt.
  _mergeNativePrompt(localDayKey(new Date()) || '');
  _armAll();
  checkMissedWorkout();
}

export function requestNotificationPermission() {
  const b = _notifyBridge();
  if (b && typeof b.requestPermission === 'function') {
    return new Promise((resolve) => {
      if (!window.__notifCB) window.__notifCB = {};
      const id = makeBridgeCallbackId('n');
      const timer = setTimeout(() => {
        if (window.__notifCB[id]) { delete window.__notifCB[id]; resolve({ granted: notificationsGranted() }); }
      }, 120000);
      window.__notifCB[id] = (res) => {
        clearTimeout(timer);
        const granted = res === 'true';
        if (granted) _armAll();
        resolve({ granted, reason: granted ? undefined : 'denied' });
      };
      try { b.requestPermission(id); }
      catch { clearTimeout(timer); delete window.__notifCB[id]; resolve({ granted: false, reason: 'error' }); }
    });
  }

  // Web path.
  if (!_hasWebNotif()) return Promise.resolve({ granted: false, reason: 'unsupported' });
  if (Notification.permission === 'granted') { _armAll(); return Promise.resolve({ granted: true }); }
  return Notification.requestPermission().then((result) => {
    if (result === 'granted') { _armAll(); return { granted: true }; }
    return { granted: false, reason: result };
  });
}

export function cancelReminders() {
  const b = _notifyBridge();
  if (b && typeof b.cancelDailyReminder === 'function') {
    try { b.cancelDailyReminder(); } catch (_) {}
  }
  if (_reminderTimer)      { clearTimeout(_reminderTimer);      _reminderTimer = null; }
  if (_weeklySummaryTimer) { clearTimeout(_weeklySummaryTimer); _weeklySummaryTimer = null; }
  if (_streakTimer)        { clearTimeout(_streakTimer);        _streakTimer = null; }
}

export function rearmReminder() {
  if (notificationsGranted()) _armAll();
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function _settings() { return _getState?.()?.settings || {}; }

// ms from `now` until the next occurrence of hour:minute (today if still ahead,
// else tomorrow). Exported for testing.
export function msUntilNextDaily(now, hour, minute) {
  const target = new Date(now);
  target.setHours(hour, minute, 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);
  return target - now;
}

function _hasLoggedToday(dateISO) {
  const state = _getState?.();
  if (!state) return false;
  // Calendar-date check across every week key, including imports/archives. The
  // old weekday lookup only saw the current PROGRAM week, so an imported workout
  // today still triggered "you haven't trained" reminders.
  return (indexSlotsByDate(state).allByDate.get(dateISO) || []).length > 0;
}

// ── Daily Workout Reminder ─────────────────────────────────────────────────────

function _getReminderTime() {
  const rt = _settings().reminderTime;
  return { hour: rt?.hour ?? 7, minute: rt?.minute ?? 30 };
}

function _armDailyReminder() {
  if (_reminderTimer) clearTimeout(_reminderTimer);
  const { hour, minute } = _getReminderTime();
  const state = _getState?.();
  const program = _program();
  // One alarm per PLANNED date, from the same decision the app renders. A rest
  // day, a moved-away day and a day that is already logged are simply absent.
  const dates = state
    ? upcomingTrainingDates(state, program, new Date(), { hour, minute })
    : [];

  // Prefer the native per-date schedule (fires when the app is closed / screen
  // off). The JS setTimeout below only fires while foregrounded, so it is the
  // browser/PWA fallback — never both, to avoid duplicate notifications.
  const b = _notifyBridge();
  if (b && typeof b.syncTrainingReminders === 'function') {
    try {
      b.syncTrainingReminders(JSON.stringify(dates), hour, minute);
      return;
    } catch (_) { /* fall through to the legacy bridge / JS timer */ }
  }
  if (b && typeof b.scheduleDailyReminder === 'function') {
    // Older Android bridge: it can only repeat daily, so cancel it when the plan
    // has no upcoming session rather than let it fire on rest days forever.
    try {
      if (dates.length) b.scheduleDailyReminder(hour, minute);
      else if (typeof b.cancelDailyReminder === 'function') b.cancelDailyReminder();
      return;
    } catch (_) { /* fall through to the JS timer */ }
  }

  if (!dates.length) return;
  _reminderTimer = setTimeout(() => {
    _fireWorkoutReminder();
    _armDailyReminder();
  }, msUntilNextDaily(new Date(), hour, minute));
}

// Compose the personalised morning reminder from the athlete's actual day:
// Hybrid Score + today's session + the mission, via the Morning Briefing
// engine. Pure (no DOM) so it is unit-testable; the score computed here uses
// yesterday's recorded history for the delta — exactly the right semantics
// for a pre-open morning push. Exported for testing.
//
// Returns null when today has nothing to prompt: a planned rest day (including
// one whose session moved away), a session already finished or in progress, or
// no active plan. A workout reminder must never announce training on a rest day.
export function composeMorningReminder(state, program, now = new Date()) {
  const decision = reminderDecision(state, program, now);
  if (!decision.shouldPrompt) return null;

  // The scheduled day, not the weekday: a session moved onto today is announced
  // with its own title on its real date.
  const selectedDay = decision.scheduledDay || decision.weekday;
  const todayISO = localDayKey(now) || localDayKey(new Date());
  const effectiveDay = resolveEffectiveDay({
    state, program, dateISO: todayISO, todayISO, days: WEEK_DAYS,
  });
  const model = computeDashboardModel(state, WEEK_DAYS, program, selectedDay, {
    today: todayISO, todayISO, effectiveDay,
  });
  const score = computeHybridScore(model, state, WEEK_DAYS, program);
  const projection = projectScore(model, state, WEEK_DAYS, { program });
  const briefing = buildMorningBriefing({
    state, model, score, projection, program, selectedDay, now,
    effectiveDay, disposition: model.disposition,
  });
  return { title: 'Morning Briefing', body: briefingToText(briefing) };
}

function _fireWorkoutReminder() {
  if (!notificationsGranted()) return;
  if (!_settings().notificationsEnabled) return;

  const state = _getState?.();
  if (!state) return;
  const now = new Date();
  const dateISO = localDayKey(now);
  if (!dateISO) return;

  // The OS alarm fires outside JS; count its delivery as the morning prompt.
  _mergeNativePrompt(dateISO);
  if (isSlotUsed(dateISO, REMINDER_SLOTS.MORNING)) return;

  const program = _program();
  const decision = reminderDecision(state, program, now);
  if (!decision.shouldPrompt) return; // rest / done / in progress / no plan

  // Preferred: the real briefing (score · session · mission). If composition
  // fails, the decision already proved there IS a due session, so a plain,
  // accurate line is still better than silence — never "rest day" copy.
  let reminder = null;
  try { reminder = composeMorningReminder(state, program, now); } catch (_) { reminder = null; }
  const title = reminder?.title || 'openHybrid';
  const body = reminder?.body || `Today: ${decision.title || 'your session'}. Open openHybrid to see the plan.`;
  notify(title, body, 'training-reminder');
  markSlot(dateISO, REMINDER_SLOTS.MORNING);
  _noteMorningPrompt(dateISO);
}

// ── Overtraining warning (R10 — fired from Home when risk is high) ────────────
// Best-effort: returns true only if a notification was actually sent, so the
// caller can record the once-per-day guard. Never throws.
export function pushOvertrainingWarning(assessment) {
  try {
    if (!assessment || assessment.level !== 'high') return false;
    if (!notificationsGranted()) return false;
    notify(assessment.headline || 'Overtraining risk',
      assessment.advice || 'Fatigue signals are stacking up — take a deload and protect recovery.',
      'overtraining-risk');
    return true;
  } catch { return false; }
}

// ── Fasting stage / goal nudges (S1d — fired on home render / app open) ───────
// Best-effort: delivers a nudge when an active fast has crossed into a new
// metabolic stage or hit its goal since the last check. The Fasting module and
// the Notifications → Fasting toggle are both enforced in the firer; `saveFn`
// persists the once-per-stage marker.
export function pushFastingStageNudge(state, saveFn) {
  try {
    if (!state) return null;
    return maybePushFastingNudge(state, { notifyFn: notify, granted: notificationsGranted(), saveFn });
  } catch { return null; }
}

// ── Missed Workout Check (fires on app open, not on a timer) ──────────────────

export function checkMissedWorkout() {
  if (!notificationsGranted()) return;
  // The master switch is the preference; the sub-toggle is narrower. The old
  // check read only the sub-toggle, so "Reminders off" still pushed this on
  // every app open.
  if (!_settings().notificationsEnabled) return;
  if (!_settings().notifMissedWorkout) return;

  const state = _getState?.();
  if (!state) return;
  const now = new Date();
  const todayISO = localDayKey(now);
  const yesterdayISO = addDaysISO(todayISO, -1);
  if (!todayISO || !yesterdayISO) return;

  // It shares the MORNING slot with the daily reminder: at most one morning
  // message, whichever is due first. The OS alarm date counts too.
  _mergeNativePrompt(todayISO);
  if (isSlotUsed(todayISO, REMINDER_SLOTS.MORNING)) return;

  const program = _program();
  // Today must still be a planned, unlogged session. This is the same decision
  // the daily reminder uses, so a rest day, a finished day or an in-progress
  // session can never receive a "you haven't trained" push.
  const today = reminderDecision(state, program, now);
  if (!today.shouldPrompt) return;

  // Yesterday must have been an effective planned session that no logged work
  // owns (moved-away, skipped, overridden-rest and rotated-away days are not
  // missed; rotation/moves into yesterday still count).
  const yesterdayEffective = resolveEffectiveDay({
    state, program, dateISO: yesterdayISO, todayISO, days: WEEK_DAYS,
  });
  const hadPlannedYesterday = (yesterdayEffective.items || []).some((item) =>
    ['planned', 'in_progress'].includes(item.state)
    && item.source !== 'one-off' && item.source !== 'manual-activity' && item.source !== 'activity-only');
  if (!hadPlannedYesterday) return;
  if (_hasLoggedToday(yesterdayISO)) return;

  const yesterdayDate = new Date(`${yesterdayISO}T12:00:00`);
  const dayLabel = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][yesterdayDate.getDay()];
  notify('Missed Session',
    `Looks like ${dayLabel}'s session wasn't logged. Still time to catch up or log it manually.`,
    'missed-workout');
  markSlot(todayISO, REMINDER_SLOTS.MORNING);
  _noteMorningPrompt(todayISO);
}

// ── Weekly Summary (18:00 on the LAST day of the athlete's week) ──────────────

/**
 * The next end-of-week instant at 18:00 for the athlete's calendar week: Sunday
 * for a Monday-start week, Saturday for a Sunday-start one. Today's own end day
 * rolls to the following week so the summary never describes a week that has
 * another day left. Exported for testing.
 * @param {Date} now
 * @param {'mon'|'sun'|string} [weekStartDay]
 */
export function nextWeekEndInstant(now, weekStartDay = 'mon') {
  const endDow = weekStartDay === 'sun' ? 6 : 0; // Sat | Sun
  const target = new Date(now);
  const days = ((endDow - now.getDay()) + 7) % 7 || 7;
  target.setDate(now.getDate() + days);
  target.setHours(18, 0, 0, 0);
  if (target <= now) target.setDate(target.getDate() + 7);
  return target;
}

function _armWeeklySummary() {
  if (_weeklySummaryTimer) clearTimeout(_weeklySummaryTimer);
  if (!_settings().notifWeeklySummary) return;

  const now = new Date();
  const target = nextWeekEndInstant(now, _settings().weekStartDay);

  _weeklySummaryTimer = setTimeout(() => {
    _fireWeeklySummary();
    _armWeeklySummary();
  }, target - now);
}

function _fireWeeklySummary() {
  if (!notificationsGranted()) return;
  if (!_settings().notificationsEnabled) return;
  // Prefer the athlete's real Week in Review (totals · PRs · score · focus);
  // fall back to the generic prompt if composition fails.
  try {
    const state = _getState?.();
    if (state) {
      const program = (typeof window !== 'undefined' && window._hybridGetProgram?.()) || null;
      const review = buildWeeklyReview(state, WEEK_DAYS, program);
      if (review.hasData) {
        notify('Week in Review', reviewToText(review, state.settings?.distanceUnit || 'km', state.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg'), 'weekly-summary');
        return;
      }
    }
  } catch (_) {}
  notify('Weekly Training Summary',
    'Your weekly training report is ready — check your progress and plan the week ahead.',
    'weekly-summary');
}

// ── Streak Alert ───────────────────────────────────────────────────────────────

function _getStreakAlertTime() {
  const t = _settings().streakAlertTime;
  return { hour: t?.hour ?? 20, minute: t?.minute ?? 0 };
}

function _armStreakCheck() {
  if (_streakTimer) clearTimeout(_streakTimer);
  if (!_settings().notifStreak) return;

  const { hour, minute } = _getStreakAlertTime();
  _streakTimer = setTimeout(() => {
    _fireStreakAlert();
    _armStreakCheck();
  }, msUntilNextDaily(new Date(), hour, minute));
}

function _fireStreakAlert() {
  if (!notificationsGranted()) return;
  if (!_settings().notificationsEnabled) return;

  const state = _getState?.();
  if (!state) return;
  const now = new Date();
  const dateISO = localDayKey(now);
  if (!dateISO) return;

  // The evening slot is independent of the morning one, so the athlete's chosen
  // night-time nudge still fires — but only once, and only when a planned
  // session is genuinely still unlogged. A planned rest day is silent.
  if (isSlotUsed(dateISO, REMINDER_SLOTS.EVENING)) return;
  const program = _program();
  const decision = reminderDecision(state, program, now);
  if (!decision.shouldPrompt) return;

  // state.streakData was never written by anything; the live streak is computed
  // from logged weeks. Reading the dead field meant a 40-day athlete was told
  // "no activity yet today". computeStreak now runs through yesterday, so the
  // number is the athlete's real streak.
  const streak = computeStreak(state.weeks || {}, WEEK_DAYS, state, dateISO).current;
  const body   = streak > 0
    ? `Don't break your ${streak}-day streak! Log something today to keep it alive. 🔥`
    : "No activity yet today — even a short session counts. Let's go! ⚡";

  notify('Streak Alert', body, 'streak-alert');
  markSlot(dateISO, REMINDER_SLOTS.EVENING);
}
