// @ts-check
// =============================================================================
// DAY VERDICT / DISPOSITION (js/brain/day-verdict.js)
//
// One coherent coaching decision for a resolved EffectiveDay. It composes:
//   • session state/identity from effective-day.js and completion owners,
//   • programme context (canonical phase/deload),
//   • evidence-gated coaching constraints (readiness, baseline, risk),
//   • presentation fields (copy, reasons, confidence, suppression placeholder).
//
// Precedence is layered, not a single weekday-first-match:
//   calendar-day resolution → individual session state → programme context
//   → coaching constraints → decision + presentation.
// Multi-session hybrid days are supported; completed morning work never hides
// an active/planned afternoon session, and an unfinished carryover remains the
// focus until resolved.
//
// Pure: no DOM, no mutation, no persisted derived state. Readiness/risk owners
// keep their scores; this module owns the actionable daily decision.
// =============================================================================
import { resolveProgramPhase } from '../programs/phase.js';
import { resolveEffectiveDay, selectFocusSession } from '../coaching/effective-day.js';
import { BUILDING_BASELINE_MESSAGE } from '../metrics/training-load.js';

function clampConfidence(value) {
  return value === 'high' || value === 'moderate' || value === 'low' ? value : 'none';
}

function reason(code, label, sourceOwner, extra = {}) {
  return { code, label, sourceOwner, confidence: extra.confidence || 'moderate', ...extra };
}

function progressionPolicyFor({ isDeload, phase, returnActive, adapted, riskHigh, baselineSufficient, focus }) {
  if (focus?.source === 'one-off' || focus?.source === 'activity-only') return 'normal';
  if (isDeload) return phase?.source === 'applied' ? 'hold-applied-deload' : 'hold-planned-deload';
  if (returnActive) return 'hold-return';
  if (adapted) return 'hold-adapted';
  if (riskHigh) return 'hold-recovery';
  if (baselineSufficient === false) return 'normal';
  return 'normal';
}

/**
 * Build the single coherent disposition for a date.
 *
 * @param {{
 *   state:any, program?:any, model?:any, effectiveDay?:any, risk?:any,
 *   todayISO?:string, days?:string[],
 * }} input
 */
export function resolveDayDisposition(input = /** @type {any} */ ({})) {
  const state = input.state || {};
  const program = input.program || null;
  const model = input.model || {};
  const todayISO = input.todayISO || undefined;
  const effectiveDay = input.effectiveDay || resolveEffectiveDay({
    state, program, dateISO: todayISO, todayISO, days: input.days,
  });
  const historical = effectiveDay.historical === true;
  const future = effectiveDay.future === true;
  const focus = selectFocusSession(effectiveDay);
  const programme = effectiveDay.programmeContext || null;
  const phase = programme?.phase || resolveProgramPhase(program, String(state?.currentWeek || '1'), state);
  const isDeload = phase.isDeload === true;
  const ready = model.ready || {};
  const readiness = ready.hasData ? ready.score : null;
  const readinessLabel = ready.baselineBuilding
    ? (ready.status || 'Building your baseline')
    : ready.hasData ? (ready.status || null) : null;
  const baseline = model.baseline || null;
  const baselineSufficient = baseline && typeof baseline.sufficient === 'boolean'
    ? baseline.sufficient
    : (baseline === null ? (model.load?.hasData === true ? true : null) : false);
  const baselineBuilding = baselineSufficient === false || ready.baselineBuilding === true;
  const risk = input.risk || model.risk || null;
  const riskLevel = risk?.level || 'none';
  const riskHigh = riskLevel === 'high';
  const readinessHigh = ready.confidence === 'high' && readiness != null && readiness >= 85;
  const readinessLow = ready.confidence === 'high' && readiness != null && readiness < 40;

  const returnActive = !historical && !!focus && focus.source !== 'one-off'
    && focus.source !== 'activity-only' && focus.fields?.returnAdjusted === true;
  const adapted = !historical && !!focus && focus.fields?.adapted === true;
  const reasons = [];
  if (focus) reasons.push(reason('session', focus.title || focus.kind?.label || 'Session', focus.source));
  if (baselineBuilding) reasons.push(reason('baseline-building', 'Training load baseline is still building', 'training-load', { confidence: 'none' }));
  if (isDeload) reasons.push(reason('deload', phase?.label || 'Deload week', 'programs/phase', { confidence: 'high' }));
  if (returnActive) reasons.push(reason('return', 'Return adjustment is active', 'workout/return-to-training'));
  if (adapted) reasons.push(reason('adapted', 'Adapted session', 'workout/time-adaptation'));
  if (readinessHigh) reasons.push(reason('readiness-high', 'Recovery signals strong', 'analytics/readiness', { confidence: 'high' }));
  if (readinessLow) reasons.push(reason('readiness-low', 'Recovery signals low', 'analytics/readiness', { confidence: 'high' }));
  if (riskHigh) reasons.push(reason('fatigue-high', risk?.headline || 'Multiple fatigue signals', 'brain/risk', { confidence: 'moderate' }));
  const skipped = effectiveDay.restInfo?.skipped || [];
  const movedAway = effectiveDay.restInfo?.movedAway || [];
  if (skipped.length) reasons.push(reason('skipped', skipped.map((item) => item.title).join(', '), 'schedule'));
  if (movedAway.length) reasons.push(reason('moved-away', movedAway.map((item) => `${item.title} → ${item.toDate}`).join(', '), 'schedule'));
  const items = effectiveDay.items || [];
  const daySummary = {
    completedCount: items.filter((item) => item.state === 'completed').length,
    activeCount: items.filter((item) => item.state === 'in_progress' || item.state === 'unfinished_carryover').length,
    plannedRemainingCount: items.filter((item) => item.state === 'planned').length,
    skippedCount: skipped.length,
    movedAwayCount: movedAway.length,
    hasCompletedWork: items.some((item) => item.state === 'completed'),
    allRelevantSessionsComplete: effectiveDay.restInfo?.allRelevantSessionsComplete === true,
  };

  /** @type {'train'|'deload'|'recover'|'ease-back'|'done'|'rest'|'in-progress'|'one-off'|'historical'} */
  let mode = 'train';
  let adviceClass = 'follow-plan';
  let headline = 'Follow your plan today';
  let advice = 'Follow the planned session and log how it feels.';
  let badge = model.rec?.badge || 'Plan';
  let status = model.rec?.status || model.load?.status || 'On track';
  let severity = 'neutral';
  let focusOverride = focus;

  if (historical) {
    mode = 'historical';
    adviceClass = 'historical';
    headline = 'Past day';
    advice = 'This is a previous day — showing what was logged.';
    badge = 'History';
    status = 'Historical';
    severity = 'neutral';
    focusOverride = null;
  } else if (future && focus && focus.state === 'planned') {
    // Planner/preview dates describe the schedule only. Readiness/risk-based
    // coaching belongs to the actual day, never to a future preview.
    if (isDeload && focus.source !== 'one-off') {
      mode = 'deload';
      adviceClass = 'keep-light';
      headline = 'Deload week — keep it light';
      advice = 'Planned recovery week on the schedule — follow the lighter prescription when this day arrives.';
      badge = 'Deload';
      status = 'Preview';
    } else {
      mode = 'train';
      adviceClass = 'preview';
      headline = 'Preview — scheduled session';
      advice = 'Preview only — this session is scheduled for a future date. No readiness-based coaching applies yet.';
      badge = 'Preview';
      status = 'Preview';
    }
    severity = 'neutral';
  } else if (focus && (focus.state === 'in_progress' || focus.state === 'unfinished_carryover')) {
    mode = focus.source === 'one-off' ? 'one-off' : 'in-progress';
    adviceClass = 'resume';
    headline = focus.source === 'one-off' ? 'Resume your one-off workout' : 'Resume your workout';
    advice = focus.carryover
      ? 'An earlier session is still unfinished — pick up where you left off or discard it before starting today’s session.'
      : 'Your work is saved. Pick up where you left off.';
    if (riskHigh) advice += ' Fatigue signals are high — keep the remaining work comfortable and finish early if it feels right; nothing is changed automatically.';
    badge = focus.carryover ? 'Unfinished' : 'In progress';
    status = focus.carryover ? 'Unfinished' : 'In progress';
    severity = 'neutral';
  } else if (focus && focus.state === 'planned') {
    if (focus.source === 'moved-in') reasons.push(reason('moved-in', 'Rescheduled into today', 'schedule'));
    if (isDeload && focus.source !== 'one-off') {
      mode = 'deload';
      adviceClass = 'keep-light';
      headline = 'Deload week — keep it light';
      advice = 'Planned recovery week. Follow the lighter prescription; no progression increase is suggested.'
        + (returnActive || adapted ? ' Return/adaptation context is noted; no extra reduction is stacked automatically.' : '');
      badge = 'Deload';
      status = 'Deload';
      severity = 'neutral';
    } else if (returnActive) {
      mode = 'ease-back';
      adviceClass = 'ease-back';
      headline = 'Ease back in today';
      advice = 'Return adjustment is active — follow the reduced load or volume. Nothing is changed automatically.';
      badge = 'Return';
      status = 'Ease back';
      severity = 'neutral';
    } else if (riskHigh || readinessLow) {
      mode = 'recover';
      adviceClass = 'recover-optional';
      headline = riskHigh ? 'Fatigue signals are elevated — keep today easy' : 'Recovery signals are low — keep today easy';
      advice = 'Keep effort comfortable and consider a lighter or shorter session if needed. Your plan is unchanged unless you choose an adjustment.';
      badge = 'Recover';
      status = 'Recovery advised';
      severity = 'caution';
    } else if (baselineBuilding) {
      mode = 'train';
      adviceClass = 'baseline-building';
      headline = 'Building your baseline';
      advice = `Building your baseline — ${BUILDING_BASELINE_MESSAGE}${adapted ? ' Adapted session — follow the adjusted workout; progression is held by design.' : ''}`;
      badge = 'Getting Started';
      status = 'Building';
      severity = 'neutral';
    } else {
      mode = 'train';
      adviceClass = 'follow-plan';
      headline = 'Follow your plan today';
      advice = adapted
        ? 'Adapted session — follow the adjusted workout; progression is held by design.'
        : readinessHigh
          ? 'You’re recovered — follow your plan today.'
          : 'Follow the planned session and log how it feels.';
      badge = model.rec?.badge || 'Plan';
      status = model.rec?.status || 'On track';
      severity = 'neutral';
    }
  } else if (focus && focus.state === 'completed') {
    if (isDeload && focus.source !== 'one-off' && focus.source !== 'activity-only') {
      // A completed session on a deload week is still done; the deload note is
      // carried in reasons/flags without overriding the completion.
      reasons.push(reason('deload-complete', 'Deload session completed', 'programs/phase'));
    }
    mode = 'done';
    adviceClass = 'completed';
    headline = 'Today’s session is logged';
    advice = focus.source === 'one-off'
      ? 'Nice work — your one-off session is logged. Recover now; nothing else is required today.'
      : 'Nice work — today’s work is logged. Recover now; the details remain editable.';
    if (effectiveDay.restInfo?.allRelevantSessionsComplete && (effectiveDay.items || []).filter((item) => item.state === 'completed').length > 1) {
      advice = 'Nice work — today’s sessions are logged. Recover now; the details remain editable.';
    }
    badge = 'Session Done';
    status = 'Complete';
    severity = 'positive';
  } else if (focus) {
    // Defensive fallback for an unexpected state: do not invent training.
    mode = 'train';
    adviceClass = 'follow-plan';
    headline = isDeload ? 'Deload week — keep it light' : 'Follow your plan today';
    advice = isDeload
      ? 'Planned recovery week. Follow the lighter prescription; no progression increase is suggested.'
      : 'Follow the planned session and log how it feels.';
  } else {
    mode = 'rest';
    adviceClass = 'rest';
    if (skipped.length) {
      headline = 'Skipped for this week';
      advice = `${skipped.map((item) => item.title).join(', ')} skipped for this week — not a missed session. Nothing was changed automatically.`;
      badge = 'Rest Day';
      status = 'Skipped';
      severity = 'neutral';
    } else if (movedAway.length) {
      const first = movedAway[0];
      headline = 'Rest day';
      advice = `${first.title} moved to ${first.toDate}. Today is rest — recover now, or choose another workout.`;
      badge = 'Rest Day';
      status = 'Recovery';
      severity = 'neutral';
    } else if (isDeload) {
      headline = 'Deload week — recovery day';
      advice = 'Planned recovery week. Use today to recover; no extra work is needed.';
      badge = 'Rest Day';
      status = 'Deload';
      severity = 'neutral';
    } else {
      headline = 'Rest day — recovery is where you grow';
      advice = 'Planned rest. Move easy if you like, but today’s work is recovery — let the adaptation happen.';
      badge = 'Rest Day';
      status = 'Recovery';
      severity = 'neutral';
    }
  }

  const progressionPolicy = progressionPolicyFor({
    isDeload, phase, returnActive, adapted, riskHigh, baselineSufficient, focus,
  });
  const progressionReason = progressionPolicy === 'normal' ? ''
    : progressionPolicy.startsWith('hold-planned')
      ? 'Planned deload week — follow the lighter prescription; no progression increase is suggested.'
      : progressionPolicy.startsWith('hold-applied')
        ? 'Applied deload week — follow the lighter prescription; no progression increase is suggested.'
        : progressionPolicy === 'hold-return'
          ? 'Return adjustment active — rebuild before adding load.'
          : progressionPolicy === 'hold-adapted'
            ? 'Adapted session — progression held by design.'
            : 'Recovery signals are elevated — keep the load and review recovery.';

  const sessionDone = mode === 'done';
  const isRestDay = mode === 'rest' || mode === 'historical' ? mode === 'rest' : effectiveDay.restInfo?.isRest === true;
  const canProjectGain = !isRestDay && !sessionDone && !historical && !future && mode !== 'in-progress'
    && mode !== 'one-off' && !!focus && focus.state === 'planned';
  /** @type {'resume'|'start'|'continue'|'review-completed'|'resolve-carryover'|'rest'|'preview-only'|'none'} */
  let nextAction;
  if (historical) nextAction = 'none';
  else if (future) nextAction = 'preview-only';
  else if (!focus) nextAction = 'rest';
  else if (focus.state === 'unfinished_carryover') nextAction = 'resolve-carryover';
  else if (focus.state === 'in_progress') nextAction = 'resume';
  else if (focus.state === 'planned') nextAction = daySummary.completedCount > 0 ? 'continue' : 'start';
  else if (focus.state === 'completed') nextAction = 'review-completed';
  else nextAction = 'none';
  const signature = [
    effectiveDay.dateISO || todayISO || '', mode, adviceClass,
    focus?.id || 'none', isDeload ? 'deload' : '',
    returnActive ? 'return' : '', adapted ? 'adapted' : '',
    baselineBuilding ? 'baseline' : '',
  ].join('|');

  return {
    schema: 1,
    dateISO: effectiveDay.dateISO || todayISO || null,
    historical,
    future,
    mode,
    coachingMode: mode,
    adviceClass,
    headline,
    advice,
    badge,
    status,
    severity,
    tone: severity === 'positive' ? 'positive' : severity === 'caution' ? 'caution' : 'neutral',
    reasons,
    confidence: baselineBuilding
      ? (ready.confidence === 'none' || !ready.hasData ? 'none' : 'low')
      : clampConfidence(ready.confidence === 'high' ? 'high' : ready.confidence || 'moderate'),
    readiness,
    evidenceGaps: Array.isArray(ready.excluded) ? ready.excluded : [],
    unknown: Array.isArray(effectiveDay.unknown) ? effectiveDay.unknown : [],
    readinessLabel,
    session: focusOverride ? {
      id: focusOverride.id,
      title: focusOverride.title,
      label: focusOverride.kind?.label || 'Session',
      source: focusOverride.source,
      state: focusOverride.state,
      day: focusOverride.day,
      weekKey: focusOverride.weekKey,
      dateISO: focusOverride.dateISO,
      originDateISO: focusOverride.originDateISO,
      carryover: focusOverride.carryover === true,
      adapted,
      returnAdjusted: returnActive,
    } : null,
    focusSessionId: focusOverride?.id || null,
    nextAction,
    daySummary,
    items,
    restInfo: effectiveDay.restInfo || { isRest: true, movedAway: [], skipped: [], notes: [] },
    programmeContext: programme,
    flags: {
      isDeload,
      isAppliedDeload: phase?.source === 'applied',
      isAdapted: adapted,
      isReturnAdjusted: returnActive,
      isSkipped: skipped.length > 0 && !focus,
      isMovedAway: movedAway.length > 0 && !focus,
      isFuture: future,
      baselineBuilding,
      highReadiness: readinessHigh,
      lowReadiness: readinessLow,
      highRisk: riskHigh,
    },
    progressionPolicy,
    progressionReason,
    canProjectGain,
    allowedAdjustments: focusOverride && focusOverride.state === 'planned'
      ? ['fit-time', 'move-date', 'swap-exercise', 'shorten', 'reduce-load']
      : [],
    // Legacy dayVerdict-compatible fields
    isDeloadWeek: isDeload,
    isRestDay,
    sessionDone,
    weekLabel: phase?.label || 'Training',
    // Presentation suppression is applied AFTER the decision is computed and
    // never changes the decision/progression/availability. No dismissal state
    // is persisted in this corrective milestone.
    presentationSuppression: { dismissed: false, signature },
    dismissalSignature: signature,
  };
}

/**
 * Compatibility wrapper used by existing tests/callers. When an EffectiveDay or
 * disposition is supplied it returns the unified decision fields; otherwise it
 * preserves the legacy model/rec-based verdict for pure callers.
 *
 * @param {any} model
 * @param {any} state
 * @param {any} program
 * @param {string} [selectedDay]
 * @param {{effectiveDay?:any, risk?:any, todayISO?:string, days?:string[]}} [options]
 */
export function dayVerdict(model, state, program, selectedDay, options = {}) {
  if (options?.effectiveDay) {
    return resolveDayDisposition({
      state, program, model, effectiveDay: options.effectiveDay, risk: options.risk,
      todayISO: options.todayISO, days: options.days,
    });
  }
  const rec = model?.rec || {};
  const wk = String(state?.currentWeek || '1');
  const phase = resolveProgramPhase(program, wk, state);
  const weekLabel = phase.label;
  const isDeloadWeek = phase.isDeload;

  const label = rec.sessionLabel || 'Rest Day';
  const isRestDay = label === 'Rest Day';
  const sessionDone = rec.badge === 'Session Done';

  const readiness = model?.ready?.hasData ? model.ready.score : null;
  const readinessLabel = model?.ready?.baselineBuilding
    ? (model.ready.status || 'Building your baseline')
    : model?.ready?.hasData ? (model.ready.status || null) : null;

  /** @type {'done'|'rest'|'deload'|'recover'|'train'} */
  let mode;
  if (sessionDone) mode = 'done';
  else if (isRestDay) mode = 'rest';
  else if (isDeloadWeek) mode = 'deload';
  else if (model?.ready?.confidence === 'high' && readiness != null && readiness < 40) mode = 'recover';
  else mode = 'train';

  const canProjectGain = !isRestDay && !sessionDone;
  return { mode, isDeloadWeek, isRestDay, sessionDone, readiness, readinessLabel, canProjectGain, weekLabel };
}

/**
 * Is the athlete's CURRENT program week a deload? Uses the canonical phase
 * resolver (label, explicit flag, applied deload, week modifier).
 * @param {any} state @param {any} program
 */
export function isProgramDeloadWeek(state, program) {
  const wk = String(state?.currentWeek || '1');
  return resolveProgramPhase(program, wk, state).isDeload;
}

/**
 * Layer-5 presentation filter for a computed disposition (design only; no
 * storage in this milestone). A dismissal can hide the daily coaching voice
 * for its exact date + signature, but it returns a presentation copy and never
 * changes the computed decision, progression policy, session availability or
 * safety flags. A changed signature/date returns un-suppressed.
 *
 * @param {any} disposition
 * @param {{ dateISO?: string|null, signature?: string|null, dismissed?: boolean }} [dismissal]
 */
export function applyPresentationSuppression(disposition, dismissal = {}) {
  if (!disposition || typeof disposition !== 'object') return disposition;
  const wantedDate = dismissal?.dateISO || null;
  const wantedSignature = dismissal?.signature || null;
  const matches = dismissal?.dismissed === true
    && (!wantedDate || wantedDate === disposition.dateISO)
    && (!wantedSignature || wantedSignature === disposition.dismissalSignature);
  return {
    ...disposition,
    presentationSuppression: {
      dismissed: matches,
      signature: disposition.dismissalSignature || null,
    },
  };
}
