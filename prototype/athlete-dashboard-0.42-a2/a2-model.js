// @ts-check
// =============================================================================
// ATHLETE DASHBOARD 0.42 Phase A.2 — combined read model
// -----------------------------------------------------------------------------
// Composes the frozen Phase A.1 dashboard model with the Phase A.2 analytics
// model, Today brief, active resume, reduced-training context and readiness
// freshness. Pure read-only; no DOM or storage access.
// =============================================================================
import { addDaysISO, localDayKey } from '../../js/dates.js';
import { resolveEffectiveDay } from '../../js/coaching/effective-day.js';
import { indexSlotsByDate } from '../../js/analytics/weekly-aggregate.js';
import { buildAthleteDashboard } from './dashboard-model.js';
import { buildAnalyticsModel } from './analytics-model.js';

function formatSyncTime(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return null;
  const d = new Date(n);
  return d.toISOString().replace('T', ' ').slice(0, 16);
}

function nextPlannedSession(state, program, todayISO, index) {
  if (!program) return null;
  for (let offset = 1; offset <= 10; offset += 1) {
    const dateISO = addDaysISO(todayISO, offset);
    const day = resolveEffectiveDay({ state, program, dateISO, todayISO, index });
    const item = (day.items || []).find((entry) => entry.source !== 'manual-activity' && entry.source !== 'activity-only'
      && ['planned', 'in_progress', 'unfinished_carryover'].includes(entry.state));
    if (item) {
      return { dateISO, title: item.title, kind: item.kind?.label || 'Planned session', state: item.state };
    }
  }
  return null;
}

function artworkTopicFor(decision, reduced) {
  const title = String(decision.title || '');
  if (reduced) return 'recovery';
  if (decision.state === 'rest' || decision.state === 'no_plan') return 'recovery';
  if (/f45|functional|conditioning|hiit|circuit/i.test(title)) return 'conditioning';
  if (/run/i.test(title)) return 'running';
  if (/cycl|bike|ride/i.test(title)) return 'cycling';
  if (/moto|enduro|motocross/i.test(title)) return 'enduro';
  return 'strength';
}

/**
 * @param {any} state
 * @param {{
 *   todayISO?: string, tz?: string, now?: Date, range?: any, selectedWeekStart?: string, selectedDate?: string,
 *   analyticsRange?: string|{id:string,startISO?:string,endISO?:string}, anchorOffset?: number,
 *   area?: string, exercise?: string, muscle?: string, recoveryMetric?: string,
 * }} [options]
 */
export function buildA2Dashboard(state, options = {}) {
  const todayISO = localDayKey(options.todayISO || new Date()) || localDayKey(new Date());
  const tz = options.tz;
  const base = buildAthleteDashboard(state, {
    todayISO, tz, now: options.now, range: options.range || state?.settings?.ui?.progress?.range || '30d',
    selectedWeekStart: options.selectedWeekStart, selectedDate: options.selectedDate,
  });
  const slotIndex = indexSlotsByDate(state, { tz });
  const analytics = buildAnalyticsModel(state, {
    todayISO, tz,
    range: options.analyticsRange || options.range || '30d',
    anchorOffset: options.anchorOffset,
    area: options.area,
    exercise: options.exercise,
    muscle: options.muscle,
    recoveryMetric: options.recoveryMetric,
  });
  const program = Array.isArray(state?.customPrograms)
    ? state.customPrograms.find((entry) => entry?.id === state?.activeProgramId) || null
    : null;
  const nextSession = nextPlannedSession(state, program, todayISO, slotIndex);
  const decision = base.today.decision;
  const effectiveItems = base.today.effectiveDay?.items || [];
  const activeItem = effectiveItems.find((item) => item.state === 'in_progress' || item.state === 'unfinished_carryover');
  const activeResume = activeItem || decision.state === 'in_progress' || decision.state === 'unresolved'
    ? {
      active: true,
      title: activeItem?.title || decision.title || 'Workout in progress',
      state: activeItem?.state || decision.state,
      source: activeItem?.source || 'today-decision',
      cta: 'Resume workout',
      detail: 'Active session lifecycle is owned by the shipped logger; preview opens the preserved Train surface and never records sets.',
    }
    : { active: false };

  const returnPlan = state?.returnPlan && typeof state.returnPlan === 'object' && !state.returnPlan.dismissed ? state.returnPlan : null;
  const adaptedToday = effectiveItems.some((item) => item.fields?.adapted || item.fields?.returnAdjusted)
    || !!returnPlan;
  const reduced = adaptedToday || returnPlan != null;
  const trainingMode = reduced
    ? {
      reduced: true,
      label: 'Reduced training',
      note: returnPlan?.reason || 'Return/reduced-training adaptation is active in the existing coaching context. Volume and load targets are intentionally conservative.',
      source: returnPlan ? 'state.returnPlan (existing coaching return plan)' : 'EffectiveDay adaptation fields',
    }
    : { reduced: false, label: 'Standard training', note: '' };

  const syncMs = state?.garmin?.lastSync || state?.garmin?.lastAttemptAt || state?.healthConnect?.lastSync || null;
  const garminConnected = state?.garmin?.connected === true;
  const healthConnected = state?.healthConnect?.connected === true;
  const lastSyncText = syncMs
    ? `${formatSyncTime(syncMs)} · ${garminConnected ? 'Garmin Connect' : healthConnected ? 'Health Connect' : 'provider sync'}`
    : (garminConnected || healthConnected ? 'Connected · no sync timestamp yet' : 'No provider connected');
  const readiness = {
    ...base.today.readiness,
    lastSyncText,
    sourceSummary: garminConnected && healthConnected
      ? 'Garmin Connect preferred over Health Connect; conflicts named, never averaged'
      : garminConnected ? 'Garmin Connect' : healthConnected ? 'Health Connect' : 'Local wellness check-ins',
  };

  const briefReasons = (base.today.briefing?.reasons || base.today.insight?.reasons || []).map((reason) => ({
    ...reason,
    evidenceKind: reason.provenance || 'derived',
  }));
  const brief = {
    eyebrow: 'Training Brief',
    title: decision.state === 'ready' ? `${decision.title} is today’s session` : decision.title,
    state: decision.state,
    summary: base.today.briefing?.summary || decision.guidance || decision.subtitle || 'No training brief is available yet.',
    reasons: briefReasons,
    programmeTarget: {
      programName: program?.name || 'No active plan',
      weekLabel: program && state?.currentWeek ? `Week ${state.currentWeek} of ${program.totalWeeks || program.durationWeeks || '—'}` : '',
      phaseLabel: base.athlete.phaseLabel || '',
      todayTarget: decision.subtitle || decision.meta || '',
      nextSession,
    },
    nextSession,
    activeResume,
    trainingMode,
    links: [
      { id: 'why', label: 'Why this brief ↗' },
      { id: 'programme', label: program ? 'Programme target' : 'Choose a plan' },
    ],
    provenance: {
      source: 'Existing local readiness, load, plan and activity owners; deterministic briefing only',
      noAi: 'No AI service, invented coaching, medical claim or automatic plan change is used.',
    },
  };
  const artworkTopic = artworkTopicFor(decision, reduced);
  const enrichedLast7Days = (base.today.last7.days || []).map((day) => {
    const effective = resolveEffectiveDay({ state, program, dateISO: day.dateISO, todayISO, index: slotIndex });
    const plannedItems = (effective.items || [])
      .filter((item) => item.source !== 'manual-activity' && item.source !== 'activity-only')
      .map((item) => {
        let status = String(item.state || 'planned');
        if (status === 'moved_away') status = 'moved';
        if (status === 'unfinished_carryover') status = 'unfinished';
        if (status === 'planned' && day.dateISO < todayISO) status = 'missed';
        const label = { planned: 'Planned', in_progress: 'In progress', unfinished: 'Unfinished', missed: 'Missed', completed: 'Completed', skipped: 'Skipped', moved: 'Moved' }[status] || status;
        return { id: item.id, title: item.title, source: item.source, status, statusLabel: label };
      });
    const pendingItems = plannedItems.filter((item) => ['planned', 'in_progress', 'unfinished', 'missed'].includes(item.status));
    const completedItems = plannedItems.filter((item) => item.status === 'completed');
    const hasRecorded = day.sessions.length > 0;
    let outcome = hasRecorded ? 'recorded' : 'rest';
    if (completedItems.length && !pendingItems.length) outcome = 'completed';
    else if (pendingItems.length) outcome = pendingItems.some((item) => item.status === 'missed') ? 'missed' : 'planned';
    else if (plannedItems.some((item) => item.status === 'skipped')) outcome = 'skipped';
    else if (plannedItems.some((item) => item.status === 'moved')) outcome = 'moved';
    return {
      ...day, plannedItems, pendingItems, completedItems,
      hasRecorded, hasPendingPlanned: pendingItems.length > 0, outcome,
      outcomeLabel: { planned: 'Planned', in_progress: 'In progress', unfinished: 'Unfinished', missed: 'Missed', completed: 'Completed', skipped: 'Skipped', moved: 'Moved', recorded: 'Recorded', rest: 'Rest' }[outcome] || outcome,
    };
  });
  const last7 = { ...base.today.last7, days: enrichedLast7Days };
  const modules = {
    running: state?.settings?.modules?.running !== false,
    fasting: state?.settings?.modules?.fasting !== false,
    health: state?.settings?.modules?.health !== false,
    recovery: state?.settings?.modules?.recovery !== false,
    hybridTraining: state?.settings?.hybridTraining !== false,
  };
  return {
    ...base,
    today: {
      ...base.today,
      last7,
      readiness,
      brief,
      activeResume,
      trainingMode,
      artworkTopic,
      modules,
    },
    analytics,
  };
}

export { buildActivityDetail } from './dashboard-model.js';
export {
  HOME_CARDS, HOME_PINNED_CARD, CATEGORY_LABELS, WEEKDAYS, WEEKDAY_SHORT, WEEKDAY_LONG,
  PERFORMANCE_KINDS, PERFORMANCE_KIND_LABELS, PLANNED_STATUS_LABELS,
  formatDurationMinutes, formatPace, formatDistanceKm, formatSleepHoursMinutes, formatWeightValue,
  isCardVisible, normalizeUi, studio3PrefsFromState,
} from './dashboard-model.js';
