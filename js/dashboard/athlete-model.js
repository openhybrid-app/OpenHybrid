// @ts-check
// =============================================================================
// ATHLETE DASHBOARD 0.42 — combined production read model
// -----------------------------------------------------------------------------
// Composes the frozen Phase A.1 dashboard model with the Phase A.2 analytics
// model, Today brief, active resume, reduced-training context and readiness
// freshness. Pure read-only; no DOM or storage access.
// =============================================================================
import { addDaysISO, localDayKey } from '../../js/dates.js';
import { resolveEffectiveDay } from '../../js/coaching/effective-day.js';
import { indexSlotsByDate } from '../../js/analytics/weekly-aggregate.js';
import { buildAthleteDashboard as buildBaseDashboard, formatSleepHoursMinutes } from './dashboard-model.js';
import { buildPersonalBaseline } from '../../js/analytics/recovery-baseline.js';
import { buildAnalyticsModel } from './analytics-model.js';
import { dashboardStateToken } from './cache-keys.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';
import { activeSetupContext } from '../analytics/comparability.js';
import { exercisePerformanceHistory } from '../workout/exercise-history.js';
import { setCalculationCohort } from '../workout/set-calculator.js';
import { extractStrengthObservations } from './strength-metrics.js';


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
// Read-only composition caches. Live app state uses a monotonic revision token
// bumped by central persistence/adopt hooks; detached state uses a dependency-
// scoped signature that excludes large unrelated GPS/photo fields. Neither path
// serialises the whole state on repeated UI interactions. Bounded (2 base / 4
// analytics entries) so multi-year history cannot grow memory without limit;
// returned models are treated as immutable read models.
const BASE_CACHE = new Map();
const ANALYTICS_CACHE = new Map();
const TODAY_ENRICHMENT_CACHE = new WeakMap();
const BASE_CACHE_LIMIT = 2;
const ANALYTICS_CACHE_LIMIT = 4;
function cacheGet(cache, key) { return key && cache.has(key) ? cache.get(key) : undefined; }
function cacheSet(cache, key, value, limit) {
  if (!key) return value;
  cache.set(key, value);
  while (cache.size > limit) cache.delete(cache.keys().next().value);
  return value;
}

function briefSessionCohort(row) {
  const cohorts = new Set((Array.isArray(row?.workingSets) ? row.workingSets : []).map((set) => setCalculationCohort(set)));
  return cohorts.size === 1 ? [...cohorts][0] : null;
}

function formatBriefWeight(kg, unit) {
  const value = fromCanonicalWeight(Number(kg), unit);
  if (!Number.isFinite(value)) return '';
  const rounded = Number(value.toFixed(unit === 'lbs' ? 1 : 2));
  return `${rounded.toLocaleString('en-AU')} ${unit}`;
}

/**
 * Derive concise, useful Training Brief evidence from the real plan
 * prescription and comparable recorded history. Never invents targets,
 * future sessions or advice; unsupported examples are simply omitted.
 */
function buildTrainingBriefFocus(state, base, { todayISO, nextSession, reduced, returnPlan }) {
  const decision = base.today?.decision || {};
  const preview = Array.isArray(decision.preview) ? decision.preview : [];
  const primary = preview.find((row) => row && row.name) || null;
  const unit = state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const focus = {
    exercise: null,
    prescription: null,
    targetText: null,
    previousPerformanceText: null,
    repDeltaText: null,
    nextHighlight: null,
    reducedNote: null,
    interruptionNote: null,
    title: '',
    summary: '',
  };
  let previousSummary = '';
  let interruptionDays = null;

  if (primary) {
    focus.exercise = primary.name;
    const sets = Number(primary.sets) || null;
    const reps = String(primary.reps ?? '').trim();
    if (sets && reps) {
      focus.prescription = `${sets} × ${reps}`;
      focus.title = `${primary.name} · ${sets} × ${reps}`;
    } else {
      focus.title = primary.name;
    }
    const prescribedWeight = Number(primary.weight);
    const suggestionWeight = Number(primary.suggestion?.weight);
    const targetWeight = Number.isFinite(prescribedWeight) && prescribedWeight > 0 ? prescribedWeight
      : (Number.isFinite(suggestionWeight) && suggestionWeight > 0 ? suggestionWeight : null);
    if (targetWeight != null && reps) focus.targetText = `${formatBriefWeight(targetWeight, unit)} × ${reps}`;

    // Comparable previous performances for this exercise (current active setup,
    // latest calculation convention). This is a read-only view of history.
    try {
      const setup = activeSetupContext(state, primary.name);
      const rows = exercisePerformanceHistory(state, primary.name, { setupId: setup.setupId, beforeDate: todayISO });
      const latestCohort = rows.find((row) => briefSessionCohort(row) != null);
      const cohort = latestCohort ? briefSessionCohort(latestCohort) : null;
      const comparable = cohort == null ? [] : rows.filter((row) => briefSessionCohort(row) === cohort);
      const sessions = [];
      for (const row of comparable) {
        const session = { date: row.date, activityId: row.activityId, rawRow: row };
        const observations = extractStrengthObservations([session], primary.name)
          .filter((entry) => entry.shape === 'reps' && entry.reps > 0 && entry.weightKg > 0);
        if (!observations.length) continue;
        const totalReps = observations.reduce((sum, entry) => sum + entry.reps, 0);
        sessions.push({ date: row.date, activityId: row.activityId || null, observations, totalReps });
      }
      sessions.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.activityId || '').localeCompare(String(a.activityId || '')));
      // Deduplicate same-date/session duplicate rows while preserving entries.
      const uniqueSessions = [];
      const seen = new Set();
      for (const session of sessions) {
        const key = `${session.date}|${session.activityId || ''}`;
        if (seen.has(key)) continue;
        seen.add(key);
        uniqueSessions.push(session);
      }
      const latest = uniqueSessions[0] || null;
      const prior = uniqueSessions[1] || null;
      if (latest) {
        const sets = latest.observations.slice().sort((a, b) => (a.setIndex || 0) - (b.setIndex || 0));
        const sameWeight = sets.every((entry) => Math.abs(entry.weightKg - sets[0].weightKg) < 0.001);
        let formatted;
        if (sameWeight) {
          const repsList = sets.slice(0, 6).map((entry) => entry.reps).join(', ');
          const remaining = sets.length > 6 ? `, +${sets.length - 6} more` : '';
          formatted = `${formatBriefWeight(sets[0].weightKg, unit)} × ${repsList}${remaining}`;
        } else {
          formatted = sets.slice(0, 4).map((entry) => `${formatBriefWeight(entry.weightKg, unit)} × ${entry.reps}`).join(', ');
          if (sets.length > 4) formatted += `, +${sets.length - 4} more`;
        }
        previousSummary = formatted;
        focus.previousPerformanceText = formatted;
      }
      if (latest && prior) {
        const delta = latest.totalReps - prior.totalReps;
        if (delta === 1) focus.repDeltaText = 'One additional rep compared with your previous session';
        else if (delta > 1) focus.repDeltaText = `${delta} additional reps compared with your previous session`;
        else if (delta === -1) focus.repDeltaText = 'One fewer rep than your previous session';
        else if (delta < -1) focus.repDeltaText = `${Math.abs(delta)} fewer reps than your previous session`;
      }
      if (latest?.date) {
        const days = Math.floor((Date.parse(`${todayISO}T12:00:00Z`) - Date.parse(`${latest.date}T12:00:00Z`)) / 86400000);
        if (Number.isFinite(days) && days >= 14) interruptionDays = days;
      }
    } catch { /* keep brief usable if history read fails */ }
  }

  const tomorrow = addDaysISO(todayISO, 1);
  if (nextSession && nextSession.dateISO === tomorrow) {
    const nextTitle = String(nextSession.title || '');
    if (/f45/i.test(nextTitle)) focus.nextHighlight = 'F45 tomorrow';
    else if (/functional|conditioning|hiit|circuit/i.test(nextTitle)) focus.nextHighlight = `${nextTitle} tomorrow`;
  }
  if (reduced) {
    if (returnPlan) {
      focus.reducedNote = 'Returning after a training interruption';
      focus.interruptionNote = 'Reduced load or volume is active in your existing return plan';
    } else {
      focus.reducedNote = 'Reduced training week';
    }
  } else if (interruptionDays != null) {
    focus.reducedNote = 'Returning after a training interruption';
    focus.interruptionNote = `Last recorded session for this lift was ${interruptionDays} days ago`;
  }

  if (!focus.title) {
    if (decision.state === 'in_progress' || decision.state === 'unresolved') focus.title = `Resume ${decision.title || 'your workout'}`;
    else if (decision.state === 'rest') focus.title = 'Recovery day';
    else if (decision.state === 'no_plan') focus.title = 'Choose a session to start';
    else focus.title = decision.title || 'Today’s training';
  }
  const parts = [];
  if (focus.reducedNote) parts.push(focus.interruptionNote ? `${focus.reducedNote} — ${focus.interruptionNote}` : focus.reducedNote);
  if (focus.nextHighlight) parts.push(focus.nextHighlight);
  if (focus.targetText) parts.push(`Target ${focus.targetText}`);
  if (focus.previousPerformanceText) parts.push(`Previous performance: ${focus.previousPerformanceText}`);
  if (focus.repDeltaText) parts.push(focus.repDeltaText);
  if (!parts.length && primary && focus.prescription) parts.push(`${primary.name} is first in today’s plan.`);
  if (!parts.length) parts.push(base.today?.briefing?.summary || decision.guidance || decision.subtitle || 'No training brief is available yet.');
  focus.summary = parts.join(' · ');
  return focus;
}

export function clearDashboardCache() { BASE_CACHE.clear(); ANALYTICS_CACHE.clear(); }
export function dashboardCacheStats() { return { baseEntries: BASE_CACHE.size, analyticsEntries: ANALYTICS_CACHE.size, baseLimit: BASE_CACHE_LIMIT, analyticsLimit: ANALYTICS_CACHE_LIMIT }; }

export function buildAthleteDashboard(state, options = {}) {
  const todayISO = localDayKey(options.todayISO || new Date()) || localDayKey(new Date());
  const tz = options.tz;
  const token = dashboardStateToken(state);
  const wantsToday = options.analyticsOnly !== true;
  const wantsAnalytics = options.todayOnly !== true;
  const analyticsRange = options.analyticsRange || options.range || '30d';
  let analytics = null;
  if (wantsAnalytics) {
    const analyticsKey = token ? JSON.stringify([
      token, todayISO, tz || null, analyticsRange,
      options.anchorOffset ?? null, options.area || null, options.exercise || null,
      options.muscle || null, options.recoveryMetric || null, options.metric || null,
      options.reps ?? null, options.goalId ?? null,
    ]) : null;
    analytics = cacheGet(ANALYTICS_CACHE, analyticsKey);
    if (!analytics) {
      analytics = buildAnalyticsModel(state, {
        todayISO, tz,
        range: analyticsRange,
        anchorOffset: options.anchorOffset,
        area: options.area,
        exercise: options.exercise,
        muscle: options.muscle,
        recoveryMetric: options.recoveryMetric,
        metric: options.metric,
        reps: options.reps,
        goalId: options.goalId,
      });
      cacheSet(ANALYTICS_CACHE, analyticsKey, analytics, ANALYTICS_CACHE_LIMIT);
    }
  }
  if (options.analyticsOnly === true) {
    return { analytics, meta: { todayISO, tz: tz || null, analyticsOnly: true } };
  }
  const nowMs = options.now instanceof Date ? options.now.getTime() : (Number.isFinite(Number(options.now)) && options.now != null ? Number(options.now) : null);
  const baseRange = options.baseRange || options.range || state?.settings?.ui?.progress?.range || '30d';
  const baseKey = token ? JSON.stringify([token, todayISO, tz || null, nowMs, baseRange, options.selectedWeekStart || null, options.selectedDate || null]) : null;
  let base = cacheGet(BASE_CACHE, baseKey);
  if (!base) {
    base = buildBaseDashboard(state, {
      todayISO, tz, now: options.now, range: baseRange,
      selectedWeekStart: options.selectedWeekStart, selectedDate: options.selectedDate,
    });
    cacheSet(BASE_CACHE, baseKey, base, BASE_CACHE_LIMIT);
  }
  if (options.todayOnly === true) {
    const cachedToday = TODAY_ENRICHMENT_CACHE.get(base);
    if (cachedToday) return { ...base, today: cachedToday, analytics: null };
  }
  const slotIndex = indexSlotsByDate(state, { tz });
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
      detail: 'Pick up where you left off. Your saved sets stay on this device; this preview only explains the resume state.',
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
      source: returnPlan ? 'existing coaching return plan' : 'today’s adapted session',
    }
    : { reduced: false, label: 'Standard training', note: '' };

  const syncMs = state?.garmin?.lastSync || state?.garmin?.lastAttemptAt || state?.healthConnect?.lastSync || null;
  const garminConnected = state?.garmin?.connected === true;
  const healthConnected = state?.healthConnect?.connected === true;
  const lastSyncText = syncMs
    ? `${formatSyncTime(syncMs)} · ${garminConnected ? 'Garmin Connect' : healthConnected ? 'Health Connect' : 'provider sync'}`
    : (garminConnected || healthConnected ? 'Connected · no sync timestamp yet' : 'No provider connected');
  const sourceSummary = garminConnected && healthConnected
    ? 'Garmin Connect preferred over Health Connect; conflicts named, never averaged'
    : garminConnected ? 'Garmin Connect' : healthConnected ? 'Health Connect' : 'Local wellness check-ins';
  const personalSourceLabel = base.today.readiness?.signals?.hrv?.sourceLabel
    || base.today.readiness?.signals?.sleep?.sourceLabel
    || base.today.readiness?.signals?.restingHR?.sourceLabel
    || (garminConnected ? 'Garmin Connect' : healthConnected ? 'Health Connect' : 'Local recovery readings');
  const formatBaseline = (key, value) => {
    if (value == null || !Number.isFinite(Number(value))) return '—';
    if (key === 'sleepHours') return formatSleepHoursMinutes(Number(value));
    if (key === 'hrv') return `${Math.round(Number(value))} ms`;
    return `${Math.round(Number(value))} bpm`;
  };
  const baselineRow = (key, label, entity, row) => {
    let baseline = null;
    try { baseline = buildPersonalBaseline(state, entity, { todayISO }); } catch { baseline = null; }
    const median = baseline?.baseline?.median;
    const count = Number(baseline?.baseline?.count) || 0;
    return {
      key, label,
      todayText: row?.valueText || '—',
      baselineText: count >= 2 && median != null ? formatBaseline(key, median) : '—',
      baselineCount: count,
      stateText: row?.stateText || 'No recent reading',
      missing: !row?.valueText,
    };
  };
  const r = base.today.readiness;
  const readinessBaselineRows = [
    baselineRow('sleepHours', 'Sleep', 'sleepHours', r.signals?.sleep || r.rows?.find((row) => row.id === 'sleepHours')),
    baselineRow('hrv', 'HRV', 'hrv', r.signals?.hrv || r.rows?.find((row) => row.id === 'hrv')),
    baselineRow('restingHR', 'Resting heart rate', 'restingHR', r.signals?.restingHR || r.rows?.find((row) => row.id === 'restingHR')),
  ];
  const readiness = {
    ...base.today.readiness,
    lastSyncText,
    sourceSummary,
    primarySourceLabel: personalSourceLabel,
    baselineRows: readinessBaselineRows,
    freshnessShort: r.hasScore
      ? `${r.updatedText || 'Updated today'} · ${personalSourceLabel}${r.confidence ? ` · ${r.confidence} confidence` : ''}`
      : r.baselineBuilding
        ? `Building baseline · ${personalSourceLabel}`
        : `${r.status || 'No recent reading'} · ${personalSourceLabel}`,
  };
  const friendlyBriefSource = (reason) => {
    const id = String(reason.id || '');
    if (id === 'readiness' || /readiness/.test(String(reason.label || ''))) return 'Readiness';
    if (id === 'load' || /load/.test(String(reason.label || ''))) return 'Training load';
    if (id === 'consistency' || /7/.test(String(reason.label || ''))) return 'Last 7 days activity';
    if (id === 'recovery-context' || /recovery/.test(String(reason.label || ''))) return 'Recovery signals';
    return reason.label || 'Local training record';
  };
  const briefReasons = (base.today.briefing?.reasons || base.today.insight?.reasons || []).map((reason) => ({
    ...reason,
    evidenceKind: reason.provenance || 'derived',
    sourceLabel: friendlyBriefSource(reason),
  }));
  const briefFocus = buildTrainingBriefFocus(state, base, { todayISO, nextSession, reduced, returnPlan });
  const brief = {
    eyebrow: 'Training Brief',
    title: briefFocus.title,
    state: decision.state,
    summary: briefFocus.summary,
    focus: briefFocus,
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
      source: 'Your local readiness, training load, plan and recorded activity',
      noAi: 'No AI service, invented coaching, medical claim or automatic plan change is used.',
      technicalSource: 'local readiness, load, plan and activity owners; deterministic briefing only',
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
  const enrichedToday = {
    ...base.today,
    last7,
    readiness,
    brief,
    activeResume,
    trainingMode,
    artworkTopic,
    modules,
  };
  if (options.todayOnly === true) TODAY_ENRICHMENT_CACHE.set(base, enrichedToday);
  return {
    ...base,
    today: enrichedToday,
    analytics: options.todayOnly === true ? null : analytics,
  };
}

export { buildActivityDetail } from './dashboard-model.js';
export {
  HOME_CARDS, HOME_PINNED_CARD, CATEGORY_LABELS, WEEKDAYS, WEEKDAY_SHORT, WEEKDAY_LONG,
  PERFORMANCE_KINDS, PERFORMANCE_KIND_LABELS, PLANNED_STATUS_LABELS,
  formatDurationMinutes, formatPace, formatDistanceKm, formatSleepHoursMinutes, formatWeightValue,
  isCardVisible, normalizeUi, studio3PrefsFromState,
} from './dashboard-model.js';
