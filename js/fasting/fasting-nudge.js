// @ts-check
// =============================================================================
// FASTING STAGE NUDGES (js/fasting/fasting-nudge.js) — S1d
//
// Zero-style pushes: a calm nudge when a fast crosses into a new metabolic
// stage, and one when the goal is reached. A pure decider + a dependency-
// injected firer, so the logic is unit-testable; real delivery is wired through
// the native NotifyBridge in notifications.js.
//
// HONEST LIMITATION (shared with every timer reminder here): the Android WebView
// freezes JS while backgrounded, so a crossing is delivered when the app is next
// foregrounded, not the instant it happens. True background delivery needs native
// scheduling — a follow-up, same as the daily reminder.
// =============================================================================
import { getFastingContext, FASTING_ZONES } from '../fasting.js';
import { moduleEnabled } from '../modules.js';

// Short, forward-looking one-liners per stage (not the long clinical description).
// Elapsed time against the athlete's own goal. No autophagy, fat-loss, hormone,
// metabolic or named-stage claim — those are unproven in a notification, and the
// same rule is asserted for the Progress band.
const STAGE_BLURB = {
  blood_sugar: 'A few hours in — your fast has started.',
  glycogen:    'Building up. Keep going if you feel good.',
  fat_adapt:   'Halfway to a typical goal — still counting.',
  ketosis:     'Past 16 hours. Stop whenever you choose.',
  deep_fast:   'A long fast now. Water, and stop when you want to.',
};

export { STAGE_BLURB };

// Pure decider: given the fasting context and the last-notified marker, return
// the single nudge to fire, or null. Never fires for the opening Fed state.
export function fastingNudge(ctx, marker) {
  if (!ctx || !ctx.active || !ctx.zone) return null;
  const m = marker || {};
  if (ctx.progressPct >= 100 && !m.goalNotified) {
    return {
      kind: 'goal', zoneId: ctx.zone.id,
      title: 'Fasting goal reached 🎉',
      body: `You hit your ${ctx.goal}h fast — now in ${ctx.zone.name}. Strong work.`,
    };
  }
  const idx = FASTING_ZONES.findIndex(z => z.id === ctx.zone.id);
  if (idx > 0 && ctx.zone.id !== m.zoneId) {
    return {
      kind: 'stage', zoneId: ctx.zone.id,
      title: `New stage: ${ctx.zone.name}`,
      body: STAGE_BLURB[ctx.zone.id] || ctx.zone.name,
    };
  }
  return null;
}

// A fresh marker for a fast that just started (or is seen for the first time).
function _freshMarker(startTime) {
  return { startTime, zoneId: 'fed', goalNotified: false };
}

// Fire at most one nudge and persist the marker on the session so it never
// repeats within a fast. Dependency-injected: notifyFn(title, body, tag),
// granted:boolean, saveFn(). Returns the nudge fired (or null) for callers/tests.
/**
 * @param {any} state
 * @param {{ notifyFn?: Function, granted?: boolean, saveFn?: Function }} [opts]
 */
export function maybePushFastingNudge(state, { notifyFn, granted, saveFn } = {}) {
  // A module the athlete switched off must not talk to them. Fasting can stay
  // active in state while hidden, so the session alone is not permission.
  if (!moduleEnabled(state, 'fasting')) return null;
  // The Notifications master switch and the narrower Fasting stage toggle are
  // both checked here so every caller is gated, not only the notifications
  // wrapper. Reminders off is a preference even when OS permission is granted.
  if (state?.settings?.notificationsEnabled !== true) return null;
  if (state?.settings?.notifFastingStage === false) return null;
  const fs = state && state.fastingSession;
  if (!fs || !fs.active || !granted) return null;
  const ctx = getFastingContext(state);
  // A new fast (startTime changed) resets the marker so its stages re-notify.
  let marker = fs._nudge;
  if (!marker || marker.startTime !== fs.startTime) marker = _freshMarker(fs.startTime);
  const nudge = fastingNudge(ctx, marker);
  if (!nudge) { fs._nudge = marker; return null; }
  if (nudge.kind === 'goal') marker.goalNotified = true;
  else marker.zoneId = nudge.zoneId;
  fs._nudge = marker;
  if (typeof notifyFn === 'function') notifyFn(nudge.title, nudge.body, 'fasting-stage');
  if (typeof saveFn === 'function') saveFn();
  return nudge;
}
