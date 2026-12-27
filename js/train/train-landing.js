// @ts-check
// =============================================================================
// TRAIN LANDING MODEL (js/train/train-landing.js) — roadmap Phase 0/2
//
// Train is a SESSION PREVIEW, not a second Home. The card carries the actual
// exercises and targets so the athlete can see the work before starting; Start
// then goes straight into the cockpit (there is no separate preview route).
//
// Today comes from `buildTodayCardModel`, the SAME model Home renders, so Train
// and Home can never disagree about what today's session is or whether it is
// finished. The week rail uses `buildHomeWeekStrip`, so the two surfaces read
// the same week.
//
// Quick start is deliberately only the UNPLANNED activities: Run / Walk / Fast.
// Today's session is the primary action; a different or empty session is
// "Choose another workout". There is no second "Workout" entry.
//
// PURE. No DOM, no state mutation.
// =============================================================================

import { buildTodayCardModel } from '../home/today-card.js';
import { buildHomeWeekStrip } from '../home/week-strip.js';
import { buildWeekPanel } from '../home/week-panel.js';
import { buildActivityHistory } from '../activities/model.js';
import { moduleEnabled } from '../modules.js';
import { localDayKey, startOfProgramWeek } from '../dates.js';
import { resolveEffectiveDay, selectFocusSession } from '../coaching/effective-day.js';
import { sessionExercisePreview } from '../workout/session-preview.js';
import { durationEstimateLabel, estimateSessionDuration } from '../workout/session-duration.js';
import { muscleCreditsForExercise } from '../exercises/catalog.js';
import { MUSCLE_LABELS } from '../analytics/calculations/volume-landmarks.js';
import { routineSummary } from '../routines/model.js';
import { buildRecoveryBrief } from '../analytics/recovery-overview-model.js';
import { analyzeReturnToTraining } from '../workout/return-to-training.js';

export { sessionExercisePreview };

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/**
 * The unplanned activities a user can start from Train. Today's session is the
 * primary action; a different or empty workout is the secondary picker.
 */
export const QUICK_START_ACTIONS = Object.freeze([
  { id: 'run', action: 'qs-run', label: 'Run', icon: 'run', hint: 'Track a run with GPS' },
  { id: 'walk', action: 'qs-walk', label: 'Walk', icon: 'activity', hint: 'Track a walk' },
  { id: 'fast', action: 'qs-fast', label: 'Fast', icon: 'clock', hint: 'Start a fasting timer' },
]);

/**
 * Core timed conditioning recorder (F45/HIIT/functional/circuit). Kept separate
 * from the module-gated run/walk/fast list because indoor conditioning needs no
 * GPS, sensor or optional module.
 */
export const CONDITIONING_QUICK_START = Object.freeze({
  id: 'conditioning', action: 'open-conditioning-timer', label: 'Conditioning', icon: 'bolt',
  hint: 'Start a timed HIIT, F45 or conditioning session',
});

const KIND_LABEL = { strength: 'Strength', run: 'Run', walk: 'Walk', ride: 'Ride' };

/**
 * The most recent dated activities, newest first. Undated legacy records are
 * excluded rather than guessed onto a day — same rule as every calendar
 * surface, so Train's "recent" list cannot show a date the rest of the app
 * disagrees with.
 * @param {any} state
 * @param {number} limit
 */
export function recentActivities(state, limit = 3) {
  const lookup = (id) => (Array.isArray(state?.customPrograms) ? state.customPrograms.find((program) => program?.id === id) : null) || null;
  const rows = buildActivityHistory(state, { programLookup: lookup }) || [];
  return rows
    .filter((row) => row && row.localDate)
    .sort((a, b) => String(b.localDate).localeCompare(String(a.localDate)))
    .slice(0, Math.max(0, limit))
    .map((row) => ({
      id: row.id,
      title: row.title || KIND_LABEL[row.kind] || 'Activity',
      kind: row.kind,
      kindLabel: KIND_LABEL[row.kind] || 'Activity',
      date: row.localDate,
      dateLabel: row.dateLabel || row.localDate,
      subtitle: row.subtitle || '',
    }));
}

/**
 * Build the Train landing model.
 *
 * @param {{
 *   state: any, program?: any, model?: any, briefing?: any,
 *   now?: Date, tz?: string, offline?: boolean, recentLimit?: number,
 *   days?: string[], weekOffset?: number, selectedDate?: string|null,
 *   programLookup?: (id: string) => any, effectiveDay?: any,
 * }} options
 */
export function buildTrainLanding(options) {
  const { state, program = null, model = null, briefing = null,
    now = new Date(), tz = undefined, offline = false, recentLimit = 3,
    days = DAY_KEYS, weekOffset = 0, selectedDate = null, programLookup = undefined,
    effectiveDay: suppliedEffectiveDay = null } = options || {};

  const todayISO = localDayKey(now, tz);
  // The single effective-day resolver owns what exists today (moves, skips,
  // retained week overrides, rotation, one-offs, completion and deload).
  const effectiveDay = suppliedEffectiveDay || resolveEffectiveDay({
    state, program, dateISO: todayISO, todayISO, days,
  });
  const focus = selectFocusSession(effectiveDay);
  const todayDay = focus?.day || null;
  const noSession = effectiveDay.restInfo?.movedAway?.length > 0 && !focus;
  const week = buildHomeWeekStrip({ state, program, days, today: todayISO });
  const today = buildTodayCardModel({
    state, program, model, briefing, now, offline, tz, todayDay, noSession,
    nextPlanned: week.nextPlanned, effectiveDay, disposition: model?.disposition || null,
  });
  // Train enables Choose a workout without an active plan; Home keeps
  // Choose a plan (the plan setup surface) beside its quiet Empty workout.
  if (today.state === 'no_plan') {
    today.primary = { action: 'open-program-workout-picker', label: 'Choose a workout' };
    today.secondary = null;
    today.description = '';
  }
  const suppressNext = today.state === 'rest'
    && (today.nextPlanned?.date
      ? !!week.nextPlanned
        && today.nextPlanned.date === week.nextPlanned.date
        && String(today.nextPlanned.title || '') === String(week.nextPlanned.title || '')
      : !week.nextPlanned);
  const weekPanel = buildWeekPanel({
    state, program, today: todayISO,
    offset: weekOffset,
    selectedDate,
    surface: 'train',
    programLookup: programLookup || undefined,
    suppressNext,
    suppressTodayDetail: true,
    strip: week,
    weightUnit: state?.settings?.weightUnit,
    distanceUnit: state?.settings?.distanceUnit,
  });
  const recent = recentActivities(state, recentLimit)
    .filter((row) => !['run', 'walk', 'ride'].includes(row.kind) || moduleEnabled(state, 'running'));
  const quickStart = QUICK_START_ACTIONS.filter((item) =>
    item.id === 'run' || item.id === 'walk' ? moduleEnabled(state, 'running')
      : item.id === 'fast' ? moduleEnabled(state, 'fasting')
        : true);

  // A session already under way is the one thing that must not be buried
  // behind a landing — the user's unsaved intent outranks browsing.
  const resumable = today.state === 'in_progress' || today.state === 'unresolved';
  // Preview only the effective session that actually exists; a moved-away/
  // rest day or one-off never falls back to the base weekday template.
  const previewFocus = focus && focus.source !== 'one-off' ? focus : null;
  const exercises = previewFocus
    ? sessionExercisePreview(state, program, previewFocus.day, previewFocus.weekKey, { todayISO })
    : [];
  const duration = previewFocus
    ? estimateSessionDuration(state, program, previewFocus.day, previewFocus.weekKey)
    : null;
  const durationLabel = durationEstimateLabel(duration);
  const durationMinutes = duration?.minutes || null;

  // Planned target muscles from the same catalogue credits the volume guide
  // uses; this is a preview of the prescribed work, not a completed claim.
  const muscleCredits = {};
  for (const exercise of exercises) {
    const credits = muscleCreditsForExercise(exercise.name) || {};
    const sets = Math.max(0, Number(exercise.sets) || 0);
    if (!sets) continue;
    for (const [id, raw] of Object.entries(credits)) {
      const credit = Number(raw);
      if (!(credit > 0)) continue;
      muscleCredits[id] = (muscleCredits[id] || 0) + sets * credit;
    }
  }
  const targetMuscles = Object.entries(muscleCredits)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([id]) => MUSCLE_LABELS[id] || id);

  const historyRows = buildActivityHistory(state) || [];
  const lastStrength = historyRows
    .filter((row) => row?.kind === 'strength')
    .sort((a, b) => String(b.localDate || '').localeCompare(String(a.localDate || '')))[0] || null;
  const routines = (Array.isArray(state?.routines) ? state.routines : [])
    .filter((routine) => routine && typeof routine === 'object' && routine.id)
    .slice()
    .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')))
    .slice(0, 2)
    .map((routine) => ({ id: routine.id, name: routine.name || 'Routine', summary: routineSummary(routine) }));

  const readiness = model?.ready || null;
  const recoveryBrief = readiness
    ? buildRecoveryBrief({ ready: readiness, recoveryEvidence: readiness.recoveryEvidence }, state, { todayISO })
    : null;
  const hasRecoverySignals = !!recoveryBrief && recoveryBrief.dataAvailability.hasNonLoadSignal && !recoveryBrief.baselineBuilding;
  const recoveryMeaningful = hasRecoverySignals
    && recoveryBrief.changes.some((change) => change.tone === 'notable' || change.tone === 'caution');
  // Context only — Milestone F will add an optional, reversible session
  // adjustment interaction here without changing long-term progression.
  const recovery = recoveryBrief ? {
    available: hasRecoverySignals,
    meaningful: recoveryMeaningful,
    status: recoveryBrief.status,
    score: recoveryBrief.supported ? recoveryBrief.score : null,
    updatedText: recoveryBrief.updatedText,
    sentence: recoveryBrief.decision?.sentence || recoveryBrief.sentence,
    decision: recoveryBrief.decision || null,
    observations: recoveryBrief.changes.map((change) => `${change.label} ${change.line}`),
    adjustmentSlot: null,
  } : null;
  const prep = {
    durationMinutes,
    durationLabel,
    equipmentName: today.equipmentName || '',
    targetMuscles,
    previous: exercises.filter((exercise) => exercise.last),
    exerciseCount: exercises.length,
    workingSets: exercises.reduce((sum, exercise) => sum + (Number(exercise.sets) || 0), 0),
    recovery,
  };
  let returnAfterBreak = { available: false, summary: '' };
  try {
    const analysis = analyzeReturnToTraining(state, { today: todayISO, program });
    if (analysis.sufficient) {
      returnAfterBreak = {
        available: true,
        summary: analysis.breakDays != null ? `${analysis.breakDays} days since your last logged session · optional adjustments` : 'Optional adjustments',
      };
    }
  } catch { /* optional contextual row */ }

  return {
    today,
    week,
    weekPanel,
    exercises,
    prep,
    resumable,
    recovery,
    returnAfterBreak,
    quickStart,
    recent,
    hasHistory: recent.length > 0,
    hasLastWorkout: !!lastStrength,
    lastWorkoutId: lastStrength?.id || null,
    routines,
  };
}
