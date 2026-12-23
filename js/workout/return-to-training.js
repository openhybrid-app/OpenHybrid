// @ts-check
// =============================================================================
// RETURN AFTER A BREAK (js/workout/return-to-training.js)
//
// Optional, understandable adjustments after an extended period without logged
// training. It reads dated local history only and NEVER rewrites programmes,
// progression or completed data. Every choice is decline-able and undoable.
//
// DISTINGUISHING EVIDENCE
//   • Real inactivity = at least one app-origin dated session exists and the
//     most recent one is beyond the established return threshold
//     (`PROGRESSION_RETURN` shared with adaptive progression: 15 / 41 days).
//   • Imported-only history (CSV/FIT/archives) is NOT proof of a break; missing
//     app records are reported as unknown rather than assumed inactivity.
//   • Restored backups keep their recorded dates; the copy says so and never
//     implies illness, injury or unrecorded training elsewhere.
//   • A new exercise or a different equipment profile gets its own starting
//     baseline rather than a reduced load carried from another lift/gym.
//
// STORAGE (additive root metadata; cleared on finish/dismiss)
//   state.returnPlan = {
//     mode: 'reduce-weight'|'reduce-sets'|'lighter-session'|'manual',
//     weightReductionPct, setsReduction, sessionDay, weekKey, createdAt
//   }
//   state.weekRepeats = [{ week, repeatedAt, previousAnchorAt }]
//   week.returnAdjustments[day] = { mode, weightReductionPct, setsReduction, createdAt }
// =============================================================================
import { localDayKey, addDaysISO, daysBetween, startOfProgramWeek, todayKey } from '../dates.js';
import { PROGRESSION_RETURN, progressionReturnStage } from './adaptive-progression.js';
import { getWeekModifier } from '../schema.js';
import { resolveProgramForState } from '../programs/resolve.js';
import { dayBlueprintForWeek } from '../programs/week-overrides.js';
import { isCompletedSet, isWarmupSet, isValidWorkingSet } from '../set-utils.js';
import { resolveExercise, canonicalExerciseId } from '../exercises/catalog.js';
import { getActiveEquipmentProfile, normalizeWeightList } from '../equipment-profiles.js';
import { exerciseLoggerHistory } from './exercise-history.js';
import { recordSessionSetPlan, sessionSetPlan } from './set-plan.js';
import { activeSessionLiftNames } from '../workout-order.js';

export const RETURN_MIN_DAYS = PROGRESSION_RETURN.EASE_START_DAYS;
export const RETURN_RESTART_DAYS = PROGRESSION_RETURN.RESTART_AFTER_DAYS;
export const RETURN_FEEDBACK = Object.freeze([
  { id: 'fresh', label: 'Feeling fresh' },
  { id: 'rusty', label: 'A little rusty' },
  { id: 'low-energy', label: 'Low energy today' },
  { id: 'skip', label: 'Prefer not to say' },
]);
export const RETURN_CHOICES = Object.freeze([
  { id: 'resume', label: 'Resume unchanged' },
  { id: 'reduce-weight', label: 'Reduce working weights' },
  { id: 'reduce-sets', label: 'Reduce working sets' },
  { id: 'lighter-session', label: 'Select a lighter return session' },
  { id: 'repeat-week', label: 'Repeat the current week' },
  { id: 'manual', label: 'Adjust manually' },
]);

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function cleanPct(value) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.max(0, Math.min(30, n)) : 0;
}

function cleanSets(value) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.max(0, Math.min(4, n)) : 0;
}

function dateOf(value) {
  return localDayKey(value);
}

function isImportedWeekKey(key) {
  return typeof key === 'string' && (key.startsWith('arch:import:') || key.startsWith('arch:fit:') || key.startsWith('arch:'));
}

function weekHasCompletedWork(week, day) {
  if (!week || typeof week !== 'object') return false;
  const sets = week.lifts?.[day] || {};
  for (const values of Object.values(sets)) {
    if (!Array.isArray(values)) continue;
    if (values.some((set) => isCompletedSet(set) || isValidWorkingSet(set))) return true;
  }
  const runs = week.runSessions?.[day];
  if (Array.isArray(runs) && runs.some((run) => run && (Number(run.dist) > 0 || String(run.time || '').trim()))) return true;
  const legacyRun = week.runs?.[day];
  if (legacyRun && (Number(legacyRun.dist) > 0 || String(legacyRun.time || '').trim())) return true;
  const headers = week.headers?.[day];
  if (headers && (headers.dist || headers.time)) {
    // imported strength headers never create a run; ignore here
  }
  return false;
}

/** Collect dated app-origin and imported sessions from stored weeks. */
function scanSessions(state) {
  const app = [];
  const imported = [];
  for (const [weekKey, week] of Object.entries(state?.weeks || {})) {
    if (!week || typeof week !== 'object') continue;
    const importedWeek = isImportedWeekKey(weekKey) || !!week.source || week.sessionKind === 'copy' && !!week.sourceActivityId;
    const dates = week.dates || {};
    for (const day of DAYS) {
      const date = dateOf(dates[day]);
      if (!weekHasCompletedWork(week, day)) continue;
      const sets = week.lifts?.[day] || {};
      let workingSets = 0;
      for (const values of Object.values(sets)) {
        if (!Array.isArray(values)) continue;
        workingSets += values.filter((set) => isValidWorkingSet(set)).length;
      }
      const entry = {
        date,
        weekKey,
        day,
        title: week.sessionTitle || week.sessionTitle || (weekKey.startsWith('session:') ? 'One-off workout' : 'Strength workout'),
        activationId: week.activationId || null,
        week: weekKey,
        workingSets,
        imported: importedWeek,
      };
      if (importedWeek) imported.push(entry);
      else app.push(entry);
    }
  }
  app.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  imported.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return { app, imported };
}

function previousConsistency(appSessions, beforeDate) {
  const cutoff = addDaysISO(beforeDate, -28);
  const recent = appSessions.filter((entry) => entry.date && entry.date <= beforeDate && entry.date >= cutoff);
  const distinctDays = new Set(recent.map((entry) => entry.date));
  const weekly = distinctDays.size / 4;
  return {
    sessionsLast28Days: distinctDays.size,
    sessionsPerWeek: Math.round(weekly * 10) / 10,
    consistent: distinctDays.size >= 8,
    label: distinctDays.size >= 8 ? 'Consistent recent training' : distinctDays.size > 0 ? 'Occasional recent training' : 'Little recent history',
  };
}

function upcomingStrengthDays(state, program, todayISO) {
  const currentWeek = Math.max(1, Number.parseInt(String(state?.currentWeek || '1'), 10) || 1);
  const weekModifier = program ? getWeekModifier(program, currentWeek) : {};
  const dayIndex = DAYS.indexOf(DAYS[(new Date(`${todayISO}T12:00:00Z`).getUTCDay() + 6) % 7]);
  const days = [];
  for (const day of DAYS) {
    const blueprint = dayBlueprintForWeek(program, currentWeek, day) || program?.days?.[day];
    const lifts = Array.isArray(blueprint?.lifts)
      ? blueprint.lifts.filter((name) => typeof name === 'string' && name.trim())
      : [];
    if (!lifts.length) continue;
    let volume = 0;
    for (const name of lifts) volume += 3;
    days.push({
      day,
      title: blueprint?.title || day,
      lifts,
      estimatedSets: volume,
      order: DAYS.indexOf(day),
      modifier: weekModifier,
    });
  }
  // Prefer today/later days in the current week; fall back to all upcoming.
  const later = days.filter((entry) => entry.order >= dayIndex);
  return (later.length ? later : days).sort((a, b) => a.order - b.order);
}

function exerciseReturnProfile(state, exerciseName, activeProfileId, todayISO) {
  const session = exerciseLoggerHistory(state, exerciseName, { scope: 'all' });
  const latest = session.latest || null;
  if (!latest) {
    return {
      name: exerciseName,
      newExercise: true,
      hasHistory: false,
      lastDate: null,
      breakDays: null,
      equipmentChanged: false,
      previousSets: 0,
      note: 'New exercise — use a conservative starting load; nothing is reduced from another lift.',
    };
  }
  const latestSets = (latest.workingSets || []).filter(isValidWorkingSet);
  const latestProfile = latestSets.map((set) => set.equipmentProfileId).find(Boolean) || null;
  const equipmentChanged = !!latestProfile && !!activeProfileId && latestProfile !== activeProfileId;
  const age = latest.date ? daysBetween(latest.date, todayISO) : null;
  return {
    name: exerciseName,
    newExercise: false,
    hasHistory: true,
    lastDate: latest.date || null,
    breakDays: age,
    equipmentChanged,
    lastEquipmentProfileId: latestProfile,
    previousSets: latestSets.length,
    previousWeight: Number(latest.weight) || 0,
    note: equipmentChanged
      ? 'Different equipment/machine from your last session — treat this as its own starting baseline, not a reduced carry-over.'
      : `Last performed ${latest.date || 'earlier'}${latestSets.length ? ` · ${latestSets.length} working set${latestSets.length === 1 ? '' : 's'}` : ''}.`,
  };
}

/**
 * Analyse whether a return adjustment is relevant, with plain-language evidence.
 *
 * @param {any} state
 * @param {{
 *   today?: string, program?: any, feedback?: string,
 *   restoredSinceLastSession?: boolean, manualWeightPct?: number, manualSetsReduction?: number,
 * }} [options]
 */
export function analyzeReturnToTraining(state, options = {}) {
  const todayISO = dateOf(options.today || new Date()) || todayKey();
  const program = options.program || (state?.activeProgramId ? resolveProgramForState(state, state.activeProgramId) : null);
  const { app, imported } = scanSessions(state);
  const lastApp = app[0] || null;
  const lastImported = imported[0] || null;
  const evidence = [];
  const base = {
    today: todayISO,
    sufficient: false,
    stage: 'none',
    reasonCode: 'no_activity_history',
    confidence: 'none',
    breakDays: null,
    lastAppSession: lastApp,
    lastImportedDate: lastImported?.date || null,
    restoredSinceLastSession: options.restoredSinceLastSession === true,
    evidence,
    consistency: { sessionsLast28Days: 0, sessionsPerWeek: 0, consistent: false, label: 'No dated history' },
    alreadyDeload: false,
    programmePosition: null,
    exercises: [],
    nextSessions: [],
    feedback: RETURN_FEEDBACK.some((entry) => entry.id === options.feedback) ? options.feedback : 'skip',
    recommended: { weightPct: 0, setsReduction: 0, lighterSessionDay: null },
    choices: [],
    message: '',
    dismissible: true,
  };
  if (!lastApp) {
    if (lastImported) {
      base.reasonCode = 'imported_history_only';
      base.message = `Only imported history is present (most recent ${lastImported.date}). Imported records alone do not show a break on this device, so no reduction is suggested.`;
      evidence.push('Imported history present — not treated as proven inactivity.');
      return base;
    }
    base.message = 'No dated training history yet, so there is no break to adjust for.';
    return base;
  }
  const age = lastApp.date ? daysBetween(lastApp.date, todayISO) : null;
  base.lastAppSession = lastApp;
  if (age == null || age <= 0) {
    base.reasonCode = 'recent_training';
    base.message = 'Your last logged session is today — nothing to adjust.';
    return base;
  }
  base.breakDays = age;
  if (age < RETURN_MIN_DAYS) {
    base.reasonCode = 'recent_training';
    base.message = `Your last logged session was ${age} day${age === 1 ? '' : 's'} ago. That is within your normal training rhythm, so no break adjustment is suggested.`;
    evidence.push(`Last logged session: ${lastApp.date} (${age} day${age === 1 ? '' : 's'} ago).`);
    return base;
  }
  const stage = progressionReturnStage(age);
  if (stage === 'normal') {
    base.reasonCode = 'recent_training';
    base.message = `Your last logged session was ${age} days ago; no automatic return adjustment is suggested.`;
    return base;
  }
  base.sufficient = true;
  base.stage = stage;
  base.reasonCode = stage === 'restart' ? 'extended_break' : 'short_break';
  base.confidence = app.length >= 3 ? 'moderate' : 'low';
  base.consistency = previousConsistency(app, lastApp.date || todayISO);
  evidence.push(`Last logged session on this device: ${lastApp.date} (${age} days ago).`);
  if (lastApp.activationId && lastApp.activationId === state?.activeActivationId) {
    evidence.push(`Last session was part of your current programme activation (${lastApp.date}).`);
  } else if (lastApp.activationId) {
    evidence.push('Last session belonged to an earlier programme activation.');
  }
  if (base.consistency.sessionsLast28Days > 0) {
    evidence.push(`${base.consistency.label}: ${base.consistency.sessionsLast28Days} session${base.consistency.sessionsLast28Days === 1 ? '' : 's'} in the 28 days before the break.`);
  }
  if (base.restoredSinceLastSession) {
    evidence.push('A backup was restored; logged dates are kept as recorded. If you trained elsewhere during this gap, choose “Resume unchanged”.');
  }
  if (lastImported && lastImported.date > lastApp.date) {
    evidence.push(`Imported history is newer (${lastImported.date}); it is shown as history but is not counted as an app-logged session.`);
  }
  const currentWeek = Math.max(1, Number.parseInt(String(state?.currentWeek || '1'), 10) || 1);
  const totalWeeks = Math.max(1, Number.parseInt(String(program?.totalWeeks || program?.durationWeeks || 12), 10) || 12);
  const modifier = program ? getWeekModifier(program, currentWeek) : {};
  const phaseLabel = String(modifier?.intensityLabel || '').trim();
  base.alreadyDeload = /\bdeload\b/i.test(phaseLabel) && !/deload\s+if/i.test(phaseLabel);
  base.programmePosition = {
    week: currentWeek,
    totalWeeks,
    phaseLabel,
    label: `Week ${currentWeek} of ${totalWeeks}${phaseLabel ? ` · ${phaseLabel}` : ''}`,
  };
  if (base.alreadyDeload) {
    evidence.push(`Week ${currentWeek} is already a planned deload week — weights are not reduced twice.`);
  }
  if (options.restoredSinceLastSession) base.confidence = 'low';

  // Recommendations are bounded heuristics, never medical or illness claims.
  let weightPct = stage === 'restart' ? (base.consistency.consistent ? 10 : 15) : (base.consistency.consistent ? 5 : 10);
  let setsReduction = stage === 'restart' ? (base.consistency.consistent ? 1 : 2) : (base.consistency.consistent ? 0 : 1);
  if (base.alreadyDeload) { weightPct = 0; setsReduction = Math.min(setsReduction, 1); }
  const feedback = base.feedback;
  if (feedback === 'fresh') weightPct = Math.max(0, weightPct - 5);
  if (feedback === 'rusty') { weightPct = Math.min(20, weightPct + 5); setsReduction = Math.min(3, setsReduction + 1); }
  if (feedback === 'low-energy') { weightPct = Math.min(20, weightPct + 5); setsReduction = Math.min(3, setsReduction + 1); }
  if (options.manualWeightPct != null) weightPct = cleanPct(options.manualWeightPct);
  if (options.manualSetsReduction != null) setsReduction = cleanSets(options.manualSetsReduction);
  base.recommended = {
    weightPct,
    setsReduction,
    lighterSessionDay: null,
    lighterSessionTitle: null,
    lighterSessionLifts: [],
  };

  // Per-exercise history/equipment distinctions for next sessions.
  const nextSessions = upcomingStrengthDays(state, program, todayISO);
  base.nextSessions = nextSessions;
  const activeProfileId = getActiveEquipmentProfile(state)?.id || null;
  const targetLifts = nextSessions[0]?.lifts || [];
  base.exercises = targetLifts.map((name) => exerciseReturnProfile(state, name, activeProfileId, todayISO));
  if (base.exercises.some((entry) => entry.equipmentChanged)) {
    evidence.push('At least one exercise was last performed on a different equipment profile; it gets its own baseline instead of a reduced load.');
  }
  if (base.exercises.some((entry) => entry.newExercise)) {
    evidence.push('New exercises in your next session start from their own conservative load.');
  }
  // Lighter return session: choose the upcoming day with the fewest lifts/sets,
  // preferring today or later; all choices are always offered, not forced.
  const lighterCandidates = (nextSessions.length ? nextSessions : []).map((session) => ({
    ...session,
    volumeScore: session.lifts.length * 3,
  })).sort((a, b) => a.volumeScore - b.volumeScore || a.order - b.order);
  const lighter = lighterCandidates[0] || null;
  if (lighter) {
    base.recommended.lighterSessionDay = lighter.day;
    base.recommended.lighterSessionTitle = lighter.title;
    base.recommended.lighterSessionLifts = lighter.lifts;
  }
  base.evidence = evidence;
  base.choices = RETURN_CHOICES.map((choice) => ({
    ...choice,
    description: describeChoice(choice.id, base),
  }));
  base.message = stage === 'restart'
    ? `It has been ${age} days since your last logged session. Your programme and progression have not been changed — choose what feels right for today.`
    : `It has been ${age} days since your last logged session. You can resume unchanged or ease back in; nothing is rewritten automatically.`;
  return base;
}

function describeChoice(choiceId, analysis) {
  const rec = analysis.recommended;
  if (choiceId === 'resume') return 'Keep the plan exactly as prescribed. Best if you trained elsewhere or feel ready.';
  if (choiceId === 'reduce-weight') {
    if (rec.weightPct <= 0) return 'A planned deload already covers this week, or nothing to reduce.';
    return `Lower suggested working weights by about ${rec.weightPct}% for the next session${rec.setsReduction ? ` and trim ${rec.setsReduction} working set${rec.setsReduction === 1 ? '' : 's'}` : ''}. Loads are suggestions only; progression is unchanged.`;
  }
  if (choiceId === 'reduce-sets') {
    return rec.setsReduction > 0
      ? `Trim about ${rec.setsReduction} working set${rec.setsReduction === 1 ? '' : 's'} from each exercise in your next session.`
      : `Trim 1 working set from each exercise in your next session.`;
  }
  if (choiceId === 'lighter-session') {
    if (!rec.lighterSessionDay) return 'No upcoming strength session found this week.';
    return `Use your lightest upcoming session (${rec.lighterSessionTitle || rec.lighterSessionDay}) with ${Math.max(1, rec.setsReduction)} fewer set${Math.max(1, rec.setsReduction) === 1 ? '' : 's'}${rec.weightPct > 0 ? ` and about ${rec.weightPct}% lighter suggested loads` : ''}.`;
  }
  if (choiceId === 'repeat-week') {
    return 'Re-anchor the current programme week to this calendar week without deleting logged history or rewriting the plan.';
  }
  if (choiceId === 'manual') return 'Choose your own weight reduction and set reduction for the next session.';
  return '';
}

/** Weight reduction that should be reflected in suggested loads for a session. */
export function returnWeightReductionPct(state, weekKey, day) {
  const week = state?.weeks?.[String(weekKey)];
  const plan = state?.returnPlan;
  const applied = week?.returnAdjustments?.[day];
  if (applied) return cleanPct(applied.weightReductionPct);
  if (!plan || plan.dismissed) return 0;
  if (plan.weekKey && String(plan.weekKey) !== String(weekKey)) return 0;
  if (plan.sessionDay && day && plan.sessionDay !== day) return 0;
  return cleanPct(plan.weightReductionPct);
}

/** Reduce a suggested display weight by the pending return percentage. */
export function applyReturnWeightReduction(state, weekKey, day, weight) {
  const pct = returnWeightReductionPct(state, weekKey, day);
  const numeric = Number(weight);
  if (!Number.isFinite(numeric) || numeric <= 0 || pct <= 0) return numeric;
  // Round down to a practical 0.5 display unit so a reduction never rounds up
  // above the intended load.
  return Math.max(0, Math.floor((numeric * (1 - pct / 100)) * 2) / 2);
}

function findNextUnstartedSession(state, program, todayISO, preferredDay = null) {
  const currentWeek = Math.max(1, Number.parseInt(String(state?.currentWeek || '1'), 10) || 1);
  const sessions = upcomingStrengthDays(state, program, todayISO);
  if (preferredDay) {
    const preferred = sessions.find((entry) => entry.day === preferredDay);
    if (preferred) return { weekKey: String(currentWeek), ...preferred };
  }
  const currentData = state?.weeks?.[String(currentWeek)];
  for (const session of sessions) {
    const lifted = currentData?.lifts?.[session.day] || {};
    const logged = Object.values(lifted).some((sets) => Array.isArray(sets) && sets.some((set) => set && (set.c || set.w)));
    const status = currentData?.sessionStatus?.[session.day];
    if (status === 'finished' || status === 'in_progress' || logged) continue;
    return { weekKey: String(currentWeek), ...session };
  }
  return sessions[0] ? { weekKey: String(currentWeek), ...sessions[0] } : null;
}

function applySetsReductionToSession(state, weekKey, day, reduction) {
  const weekData = state?.weeks?.[String(weekKey)];
  const lifts = weekData?.lifts?.[day];
  if (!lifts || typeof lifts !== 'object') return 0;
  let reduced = 0;
  for (const [name, sets] of Object.entries(lifts)) {
    if (!Array.isArray(sets) || sets.some(isCompletedSet)) continue;
    const working = sets.filter((set) => !isWarmupSet(set));
    const target = Math.max(1, working.length - Math.max(0, reduction));
    if (target >= working.length) continue;
    // Trim from the end, preserving warm-ups and order.
    let toRemove = working.length - target;
    for (let i = sets.length - 1; i >= 0 && toRemove > 0; i -= 1) {
      if (isWarmupSet(sets[i])) continue;
      sets.splice(i, 1);
      toRemove -= 1;
      reduced += 1;
    }
    recordSessionSetPlan(weekData, day, name, target);
  }
  return reduced;
}

/**
 * Apply one return choice. Mutates only pending metadata, the next unstarted
 * session's plan scaffold (never completed sets) or current week anchor for
 * repeat-week. Return snapshot allows Undo.
 *
 * @param {any} state
 * @param {any} analysis
 * @param {string} choiceId
 * @param {{ today?: string, manualWeightPct?: number, manualSetsReduction?: number,
 *   now?: Date, program?: any }} [options]
 */
export function applyReturnChoice(state, analysis, choiceId, options = {}) {
  if (!state || !analysis) return { ok: false, reason: 'No return analysis.' };
  if (!RETURN_CHOICES.some((entry) => entry.id === choiceId)) return { ok: false, reason: 'Unknown choice.' };
  const now = options.now instanceof Date ? options.now : new Date();
  const todayISO = dateOf(options.today || analysis.today || now) || todayKey();
  const snapshot = {
    returnPlan: state.returnPlan ? JSON.parse(JSON.stringify(state.returnPlan)) : null,
    weekStartedAt: state.weekStartedAt || null,
    weekRepeats: Array.isArray(state.weekRepeats) ? JSON.parse(JSON.stringify(state.weekRepeats)) : null,
    weekKey: null,
    day: null,
    daySnapshot: null,
  };
  if (choiceId === 'resume') {
    delete state.returnPlan;
    return { ok: true, choice: 'resume', message: 'Resume unchanged — your plan and progression are untouched.', snapshot, applied: {} };
  }
  const program = options.program || resolveProgramForState(state, state.activeProgramId);
  if (choiceId === 'repeat-week') {
    const currentWeek = Math.max(1, Number.parseInt(String(state.currentWeek || '1'), 10) || 1);
    if (!Array.isArray(state.weekRepeats)) state.weekRepeats = [];
    state.weekRepeats.push({
      week: currentWeek,
      repeatedAt: now.toISOString(),
      previousAnchorAt: state.weekStartedAt || null,
    });
    if (state.weekRepeats.length > 20) state.weekRepeats = state.weekRepeats.slice(-20);
    state.weekStartedAt = startOfProgramWeek(todayISO);
    state.weekAdvanceSnoozedUntil = null;
    delete state.returnPlan;
    return {
      ok: true, choice: 'repeat-week', snapshot,
      message: `Week ${currentWeek} now starts from this week again. Logged sessions keep their original dates and the programme was not rewritten.`,
      applied: { week: currentWeek, weekStartedAt: state.weekStartedAt },
    };
  }
  const weightPct = choiceId === 'manual'
    ? cleanPct(options.manualWeightPct ?? analysis.recommended.weightPct)
    : cleanPct(analysis.recommended.weightPct);
  let setsReduction = choiceId === 'manual'
    ? cleanSets(options.manualSetsReduction ?? analysis.recommended.setsReduction)
    : cleanSets(analysis.recommended.setsReduction);
  if (choiceId === 'reduce-sets') setsReduction = Math.max(1, setsReduction);
  if (choiceId === 'lighter-session') setsReduction = Math.max(1, setsReduction);
  if (choiceId === 'reduce-weight' && weightPct <= 0 && setsReduction <= 0) {
    return { ok: false, reason: 'A planned deload already covers this week — no extra reduction is needed. You can still choose another option.' };
  }
  const preferredDay = choiceId === 'lighter-session' ? analysis.recommended.lighterSessionDay : null;
  const target = findNextUnstartedSession(state, program, todayISO, preferredDay);
  if (!target) {
    return { ok: false, reason: 'No upcoming session is available to adjust.' };
  }
  const weekData = state.weeks?.[target.weekKey];
  if (!weekData?.lifts?.[target.day]) {
    return { ok: false, reason: 'The next session is not materialised yet. Reopen the app and try again.' };
  }
  snapshot.weekKey = target.weekKey;
  snapshot.day = target.day;
  snapshot.daySnapshot = JSON.parse(JSON.stringify({
    lifts: weekData.lifts[target.day],
    liftMeta: weekData.liftMeta?.[target.day] || {},
    returnAdjustments: weekData.returnAdjustments?.[target.day] || null,
  }));
  const appliedSets = setsReduction > 0 ? applySetsReductionToSession(state, target.weekKey, target.day, setsReduction) : 0;
  if (!weekData.returnAdjustments || typeof weekData.returnAdjustments !== 'object') weekData.returnAdjustments = {};
  weekData.returnAdjustments[target.day] = {
    mode: choiceId,
    weightReductionPct: weightPct,
    setsReduction,
    setsTrimmed: appliedSets,
    createdAt: now.toISOString(),
  };
  state.returnPlan = {
    mode: choiceId,
    weightReductionPct: weightPct,
    setsReduction,
    sessionDay: target.day,
    weekKey: target.weekKey,
    createdAt: now.toISOString(),
  };
  const bits = [];
  if (weightPct > 0) bits.push(`suggested loads about ${weightPct}% lighter`);
  if (appliedSets > 0) bits.push(`${appliedSets} working set${appliedSets === 1 ? '' : 's'} trimmed`);
  if (!bits.length) bits.push('no changes applied');
  return {
    ok: true,
    choice: choiceId,
    snapshot,
    target: { weekKey: target.weekKey, day: target.day, title: target.title },
    message: `${choiceId === 'lighter-session' ? 'Lighter session selected' : 'Return adjustment applied'}: ${bits.join(' and ')} for ${target.title}. Nothing else in your programme changed.`,
    applied: { weightPct, setsReduction, setsTrimmed: appliedSets, weekKey: target.weekKey, day: target.day },
  };
}

/** Clear a pending return plan (finish, dismiss, or user removes it). */
export function clearReturnPlan(state) {
  if (!state) return false;
  delete state.returnPlan;
  return true;
}

/** Undo a previously applied return choice. */
export function undoReturnChoice(state, snapshot) {
  if (!state || !snapshot) return false;
  if (snapshot.returnPlan) state.returnPlan = JSON.parse(JSON.stringify(snapshot.returnPlan));
  else delete state.returnPlan;
  if (snapshot.weekStartedAt != null) state.weekStartedAt = snapshot.weekStartedAt;
  if (snapshot.weekRepeats) state.weekRepeats = JSON.parse(JSON.stringify(snapshot.weekRepeats));
  if (snapshot.weekKey && snapshot.day && snapshot.daySnapshot) {
    const weekData = state.weeks?.[String(snapshot.weekKey)];
    if (weekData) {
      weekData.lifts[snapshot.day] = JSON.parse(JSON.stringify(snapshot.daySnapshot.lifts));
      if (!weekData.liftMeta) weekData.liftMeta = {};
      weekData.liftMeta[snapshot.day] = JSON.parse(JSON.stringify(snapshot.daySnapshot.liftMeta));
      if (weekData.returnAdjustments) {
        if (snapshot.daySnapshot.returnAdjustments) weekData.returnAdjustments[snapshot.day] = snapshot.daySnapshot.returnAdjustments;
        else delete weekData.returnAdjustments[snapshot.day];
        if (!Object.keys(weekData.returnAdjustments).length) delete weekData.returnAdjustments;
      }
    }
  }
  return true;
}

/** Whether any return adjustment is currently pending/applied. */
export function hasReturnAdjustment(state) {
  return !!state?.returnPlan || Object.values(state?.weeks || {}).some((week) =>
    week?.returnAdjustments && Object.keys(week.returnAdjustments).length > 0);
}

/** Human summary of the pending return plan for the cockpit/home. */
export function returnPlanLabel(state) {
  const plan = state?.returnPlan;
  if (!plan) return '';
  const bits = [];
  if (plan.weightReductionPct > 0) bits.push(`${plan.weightReductionPct}% lighter suggested loads`);
  if (plan.setsReduction > 0) bits.push(`${plan.setsReduction} fewer set${plan.setsReduction === 1 ? '' : 's'}`);
  return bits.length ? `Return adjustment: ${bits.join(' · ')}` : '';
}

export { canonicalExerciseId, normalizeWeightList, resolveExercise, sessionSetPlan };
