// ==========================================
// SESSION RECAP (js/session-recap.js)
// A full-screen review of one day's completed session: headline stats, a
// per-lift strength breakdown, run/walk details, and a few honest,
// session-derived insights. Opened after finishing a session and by tapping a
// completed day in the calendar.
//
// buildSessionRecap() is pure (state, week, day) → structured summary — unit
// tested. Rendering + show/hide touch the DOM.
// ==========================================
import { captureReturn, pushNavigation, retireNavigation } from './navigation/history.js';
import {
  SET_MODE, formatDistance, formatDuration, isCompletedSet, isRepSet, isWarmupSet,
  isValidWorkingSet, setCompletedReps, setModeOf, setSummary, setVolume,
} from './set-utils.js';
import { renderRunMap } from './workout-map.js';
import { runDaySummary, runSessionsForDay } from './state/run-sessions.js';
import { storedRunCadence } from './activities/cadence.js';
import { insightsForSession } from './analytics/insights/build-insights.js';
import { paceZoneColour } from './analytics/utils.js';
import { hapticSuccess } from './haptics.js';
import { jtStoredRoleTag } from './programs/jt-shed-model.js';
import { formatSessionDuration } from './strength/duration.js';
import { plural } from './util.js';
import { buildSessionMuscles } from './home/session-muscles.js';
import { muscleHeatmapHTML } from './home/body-heatmap.js';
import { icon } from './ui/icons.js';
import { sharePRCard, topPR } from './brain/pr-share.js';
import { shareWorkoutCard } from './share/workout-share.js';
import { buildRecapGarminSummary } from './activities/activity-physiology.js';
import { calculateSet, hasSetCalculation } from './workout/set-calculator.js';
import { shareSetSnapshot } from './share/studio-model.js';
import { formatPaceClock, formatRunDistance, formatRunPace } from './workout/run-units.js';
import { showToast } from './state.js';
import { resolveProgramForState } from './programs/resolve.js';
import { strengthSessionTitle } from './workout/planned-session.js';
import { buildHomeWeekStrip } from './home/week-strip.js';
import { addDaysISO, todayKey } from './dates.js';
import {
  evaluateAdaptiveLift, evaluateProgressionDecision, resolveNextAdaptiveSlot,
  resolveNextProgressionSlot, suggestProgression,
} from './engine.js';
import { isJtShedProgram } from './programs/jt-shed-model.js';
import { isShedPplulProgram } from './programs/shed-pplul-model.js';
import { resolveExercise } from './exercises/catalog.js';
import { sanitizeGpsQuality } from './gps/route-quality.js';
import { estimatedE1rmForSet } from './strength/e1rm.js';
import { fromCanonicalWeight } from './metrics/weight-unit.js';
import {
  bestRecordForSession, bestRecordFromHistory, isRecord, prKindLabel,
  recordCandidates, recordPreviousValue, previousComparableRecord,
} from './strength/records.js';
import { exercisePerformanceHistory } from './workout/exercise-history.js';
import { buildSessionComparison } from './workout/session-comparison.js';
import { resolvedLoadMode } from './workout/load-mode.js';
import { accountStrengthSet } from './workout/volume-accounting.js';
import { volumeExplanationHTML } from './workout/volume-explanation.js';
import { canonicalRecordView } from './workout/canonical-set-view.js';
import { hasCanonicalPlan } from './progression/canonical-plan.js';
import { recommendationForLift, recommendationTargetText, recommendationActionLabel, recommendationExplanationText } from './progression/service.js';
import { hasStrengthActivity } from './activities/model.js';
import { strengthActivityKey, runActivityKey, getCustomActivityTitle, resolveActivityTitle } from './activities/titles.js';
import { uniformSetupIdForSets } from './workout/setup-id.js';
import { resolveExerciseSetupContext, setupIncrementKg } from './workout/exercise-setups.js';
import { resolveExerciseProgressionStrategy } from './workout/exercise-progression.js';

let _getState = null;
export function initSessionRecap(getStateFn) { _getState = getStateFn; }

// C6b — share the session's biggest PR as an image (from the recap Share button).
export function sharePRFromRecap() {
  const state = _getState?.();
  if (!state) return;
  const { week, day, sessionId } = _recapCtx;
  const recap = buildSessionRecap(state, week, day, sessionId, sessionId ? 'run' : 'all');
  const pr = topPR(recap.lifts);
  if (!pr) { showToast('No PR to share from this session'); return; }
  sharePRCard(pr, state, { showToast });
}

// Share the WHOLE session, not only a PR. The card is built from the same recap
// model this screen renders.
export function shareWorkoutFromRecap() {
  const state = _getState?.();
  if (!state) return;
  const { week, day, sessionId } = _recapCtx;
  const recap = buildSessionRecap(state, week, day, sessionId, sessionId ? 'run' : 'all');
  shareWorkoutCard(recap, { title: recap.title, showToast });
}

// V2 — Summary | Breakdown, remembered across a single recap's open lifetime.
let _recapTab = 'summary';
let _recapCtx = { week: null, day: null, sessionId: null, finished: false };

// One history scan per lift: the rows up to this saved workout's date. The exact
// activity is retained for the projection; everything after it is excluded so a
// later workout cannot rewrite what this receipt reports. When a setup bucket
// is supplied, only comparable sessions for that setup are returned.
function receiptRowsFor(state, week, day, liftName, dateISO, setupId) {
  const options = {
    scope: 'all',
    beforeDate: dateISO || undefined,
  };
  if (setupId !== undefined) options.setupId = setupId;
  const rows = exercisePerformanceHistory(state, liftName, options);
  return {
    rows,
    priorRows: rows.filter((row) => !(row.weekKey === week && row.day === day)),
  };
}

const PR_TITLES = Object.freeze({
  e1rm: 'New estimated 1RM best',
  hold: 'Longest hold',
  carry: 'Longest carry',
  reps: 'Most reps at this load',
});

function timeToSeconds(t) {
  if (!t) return 0;
  const p = String(t).split(':').map(Number);
  if (p.some(isNaN)) return 0;
  if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
  if (p.length === 2) return p[0] * 60 + p[1];
  return p[0] || 0;
}

function pacePerKm(distKm, timeStr) {
  const secs = timeToSeconds(timeStr);
  if (!secs || !distKm || distKm <= 0) return null;
  return formatPaceClock(secs / distKm);
}

// Pure: assemble the recap for one (week, day). Never throws on sparse data.
export function buildSessionRecap(state, week, day, sessionId = null, activityKind = 'all') {
  const wd       = state?.weeks?.[week] || {};
  const dayLifts = wd.lifts?.[day] || {};
  const exactRun = sessionId
    ? runSessionsForDay(wd, day).find(run => run.sessionId === sessionId)
    : null;
  const runSummary = activityKind === 'strength'
    ? {}
    : (sessionId ? (exactRun || {}) : runDaySummary(wd, day));
  const run      = Object.keys(runSummary).length ? runSummary : null;
  const gymStats = activityKind === 'run' ? {} : wd.gymStats?.[day] || {};
  const gymRpe   = activityKind === 'run' ? '' : wd.gymRpe?.[day] || '';
  const dateISO  = exactRun?.localDate || wd.dates?.[day] || null;
  const weightUnit = state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const distanceUnit = state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
  // FIT strength files carry duration/HR/calories but no exercise names, so
  // `workingSets` is legitimately 0. That is still a real session — treating it
  // as empty made the Activities detail say "Nothing logged for this day yet."
  const hasGymStats = ['time', 'avgHR', 'maxHR', 'cals', 'trainingEffect', 'te']
    .some((key) => gymStats[key] != null && String(gymStats[key]).trim() !== '')
    || (Array.isArray(gymStats.gymSets) && gymStats.gymSets.length > 0);

  // ── Strength ──
  let tonnage = 0, partialTonnage = 0, workingSets = 0, warmupSets = 0, totalReps = 0;
  const lifts = [];
  const program = resolveProgramForState(state, wd.programId || state?.activeProgramId);
  for (const name in dayLifts) {
    if (activityKind === 'run') break;
    const sets = dayLifts[name];
    if (!Array.isArray(sets)) continue;
    const setAccounts = sets.map((s) => ({ set: s, account: accountStrengthSet(s) }));
    const accountFor = new Map(setAccounts.map((entry) => [entry.set, entry.account]));
    const done = setAccounts.filter((entry) => entry.account.working).map((entry) => entry.set);
    const partialDone = setAccounts.filter((entry) => entry.account.partial).map((entry) => entry.set);
    if (!done.length && !partialDone.length) continue;
    let liftVol = 0, liftPartialVol = 0, liftWarmupVol = 0, bestE1 = 0, topSet = null, liftReps = 0, topShape = null;
    let liftStructuredSets = 0, liftStructuredSegments = 0;
    const shapeSource = done.length ? done : partialDone;
    const shape = shapeSource.every((s) => !isRepSet(s)) ? setModeOf(shapeSource[0]) : SET_MODE.REPS;
    for (const partial of partialDone) {
      const account = accountFor.get(partial);
      liftPartialVol += account?.partialVolumeKg ?? setVolume(partial);
      liftReps += setCompletedReps(partial);
    }
    for (const set of sets) {
      if (!isWarmupSet(set) || !isCompletedSet(set)) continue;
      const account = accountFor.get(set);
      liftWarmupVol += account?.warmupVolumeKg ?? setVolume(set);
    }
    done.forEach((s) => {
      const account = accountFor.get(s);
      if (account?.structured === true) {
        liftStructuredSets += 1;
        liftStructuredSegments += Number(account.segmentCount) || 0;
      }
      const view = canonicalRecordView(s);
      const calc = hasSetCalculation(view) ? calculateSet(view) : null;
      liftVol += account?.workingVolumeKg ?? setVolume(s);
      const mode = view?.shape || view?.mode || setModeOf(s);
      if (shape !== SET_MODE.REPS) {
        const value = shape === SET_MODE.TIME ? Number(view.sec) || 0 : Number(view.dist) || 0;
        if (!topShape || value > topShape.value) {
          topShape = { mode: shape, value, weight: parseFloat(view.w) || calc?.externalLoadKgPerRep || 0 };
        }
      }
      const completedReps = setCompletedReps(s);
      liftReps += completedReps;
      const setWeight = calc?.externalLoadKgPerRep || parseFloat(view?.w) || 0;
      const setReps = completedReps;
      // A hold/carry has no reps. Leaving `topSet` at {w:0,r:0} made the summary
      // read "0 kg × 0" beside a perfectly good 60-second plank.
      if (setReps > 0 && (!topSet || setWeight > topSet.w || (setWeight === topSet.w && setReps > topSet.r))) {
        topSet = {
          w: setWeight,
          r: setReps,
          assistKg: parseFloat(view?.assistKg) || 0,
          loadMode: view?.calc?.loadMode || view?.loadMode || resolvedLoadMode(s, name),
        };
      }
      const est = estimatedE1rmForSet(name, s);
      if (est > bestE1) bestE1 = est;
    });
    tonnage += liftVol;
    partialTonnage += liftPartialVol;
    workingSets += done.reduce((sum, s) => sum + (accountFor.get(s)?.workingSet ?? (isValidWorkingSet(s) ? 1 : 0)), 0);
    warmupSets += sets.filter((set) => isWarmupSet(set) && isCompletedSet(set)).length;
    totalReps += liftReps;

    // Full per-set list (working + warm-ups, in order) for the Breakdown grid.
    const setList = sets
      .flatMap((s, index) => {
        const account = accountFor.get(s);
        const calc = hasSetCalculation(s) ? calculateSet(s) : null;
        const partial = account ? account.partial === true : (calc?.partial === true && !isCompletedSet(s));
        if (!account && !isCompletedSet(s) && !partial) return [];
        return [{
        shareSet: shareSetSnapshot(s), index: index + 1,
        ...(s.sides && typeof s.sides === 'object' ? { sides: s.sides } : {}),
        ...(hasSetCalculation(s) ? { calc: s.calc, calcVersion: s.calcVersion } : {}),
        ...(Array.isArray(s.segments) && s.segments.length ? { segments: s.segments.map((seg) => ({ ...seg })) } : {}),
        ...(s.setId ? { setId: s.setId, blockId: s.blockId || null, class: s.class || 'working' } : {}),
        w: parseFloat(s.w) || 0, r: parseInt(s.r, 10) || 0,
        mode: setModeOf(s), sec: Number(s.sec) || 0, dist: Number(s.dist) || 0,
        warmup: isWarmupSet(s), working: account ? account.working === true : isValidWorkingSet(s), partial, type: s.type || '', failure: s.failure === true,
        bw: s.bw === true, loadMode: s.loadMode, assistKg: s.assistKg,
        note: String(s.note || '').trim(),
        rir: s.rir != null ? s.rir : (s.rpe != null ? 10 - s.rpe : null),
        vol: Math.round(account ? (account.workingVolumeKg + account.partialVolumeKg) : setVolume(s)),
        // Snapshot role metadata (J&T tiers) so history shows the ORIGINAL set
        // roles from the completed session, never re-derived from the current
        // program. Absent on pre-role / non-J&T workouts → no chip (unchanged).
        role: s.role || null, roleReps: s.roleReps ?? null,
        }];
      });

    // Muscle credits are owned by buildSessionMuscles (the same reducer the
    // body map and analytics use), so the bar list and the map cannot disagree.
    // It is built once below from the day's completed working sets.

    // PR: this session's best of each shape compares against the all-time best
    // of that SAME shape from every prior session. A hold never competes with a
    // rep set, a carry never becomes an e1RM, and a mixed session can earn one
    // badge per kind. Rep records are compared PER LOAD BUCKET, not only at the
    // heaviest load, so a 60 kg rep record is not missed because the same
    // session also trained 80 kg. Prior history is required — a first-ever lift
    // is a baseline.
    //
    // PR baselines stay all-time; "Last time" and the next-session projection
    // compare only the setup context this saved workout actually recorded.
    const setupReading = uniformSetupIdForSets(done);
    const comparableSetup = setupReading.ok;
    const receiptSetupId = setupReading.setupId;
    const receiptHistory = receiptRowsFor(state, week, day, name, dateISO);
    const setupHistory = comparableSetup
      ? receiptRowsFor(state, week, day, name, dateISO, receiptSetupId)
      : { rows: [], priorRows: [] };
    const priorRows = receiptHistory.priorRows;
    const priorRow = setupHistory.priorRows[0] || null;
    const sessionRecords = bestRecordForSession(name, done);
    const priorRecords = bestRecordFromHistory(name, priorRows, state);
    const prKinds = recordCandidates(sessionRecords)
      .filter((candidate) => isRecord(candidate.kind, candidate, previousComparableRecord(priorRecords, candidate)))
      .map((candidate) => ({
        kind: candidate.kind,
        label: prKindLabel(candidate.kind),
        title: PR_TITLES[candidate.kind],
        value: candidate.value,
        previousBest: recordPreviousValue(candidate.kind, candidate, previousComparableRecord(priorRecords, candidate)),
        load: candidate.load,
      }));
    const pr = prKinds.length > 0;
    const e1rmPr = prKinds.some((entry) => entry.kind === 'e1rm');

    // The closure openGym gets right: show what was done last time and what the
    // current progression would prescribe next time. Only when the session
    // carries a real prescribed rep target — a free-logged set has no target to
    // judge progression against, so the next line is omitted rather than
    // inventing a load.
    const prescribedReps = done.map((s) => parseInt(s.tr, 10) || 0).filter((v) => v > 0);
    const repTarget = prescribedReps.length ? Math.min(...prescribedReps) : 0;
    const loadModes = done.map((set) => set?.calc?.loadMode || resolvedLoadMode(set, name, state));
    const uniformMode = loadModes.length > 0 && loadModes.every((mode) => mode === loadModes[0]);
    let next = null;
    if (program && comparableSetup) {
      const barbell = resolveExercise(name)?.equipment?.includes('barbell') === true;
      const specialized = isJtShedProgram(program) || isShedPplulProgram(program);
      // A legacy receipt with no activation/program identity has no reliable
      // comparable occurrence. Authored models keep their existing receipt copy.
      const identified = !!(wd.activationId && wd.programId);
      const setupContext = resolveExerciseSetupContext(state, name, receiptSetupId);
      const setupIncrement = setupIncrementKg(setupContext.setup) || state?.settings?.progressionIncrement;
      const legacySuggestion = () => {
        const suggestion = suggestProgression(done, repTarget, {
          increment: setupIncrement,
          style: resolveExerciseProgressionStrategy(state, name, {
            programStyle: program?.progressionStyle,
          }).style,
          weightGoal: state?.settings?.weightGoal,
          unit: weightUnit,
          show: value => `${displayLoad(value, weightUnit)} ${weightUnit}`,
        });
        if (suggestion && suggestion.action !== 'baseline' && Number(suggestion.weight) > 0) next = suggestion;
      };
      if (specialized) {
        // Authored J&T/Shed models keep their legacy next-time copy, but an
        // unfinished/partially completed receipt must not project a load.
        if (repTarget > 0 && uniformMode && wd?.sessionStatus?.[day] === 'finished') legacySuggestion();
      } else if (barbell) {
        if (repTarget > 0 && uniformMode && identified && dateISO) {
          // Project only the next verified matching slot under this activation.
          // The decision is evaluated from the rows up to THIS workout, so later
          // sessions cannot retroactively change this receipt.
          const nextSlot = resolveNextProgressionSlot(state, {
            weekKey: week,
            day,
            exerciseName: name,
            date: dateISO,
            program,
            programId: wd.programId,
            activationId: wd.activationId,
            unit: weightUnit,
            setupId: receiptSetupId,
          });
          if (nextSlot) {
            try {
              const decisionRows = setupHistory.rows.filter((row) =>
                row.activationId === wd.activationId
                && row.programId === wd.programId
                && row.day === day);
              const decision = evaluateProgressionDecision(state, nextSlot, {
                occurrences: decisionRows,
                exactActivity: { weekKey: week, day },
              });
              if (['load-up', 'rep-up', 'hold'].includes(decision.action) && decision.weight != null) {
                next = { ...decision, rationale: decision.reason };
              }
            } catch {
              next = null;
            }
          }
        }
      } else if (identified && dateISO) {
        // Non-barbell/dumbbell/machine/bodyweight/assisted/timed/distance: the
        // same pure evaluator the logger and Progress use explains the next
        // session from rows frozen at THIS workout's date. No later session can
        // retroactively change an earlier receipt.
        const nextSlot = resolveNextAdaptiveSlot(state, {
          weekKey: week,
          day,
          exerciseName: name,
          date: dateISO,
          program,
          programId: wd.programId,
          activationId: wd.activationId,
          unit: weightUnit,
          setupId: receiptSetupId,
        });
        if (nextSlot) {
          try {
            const decisionRows = setupHistory.rows.filter((row) =>
              row.activationId === wd.activationId
              && row.programId === wd.programId
              && row.day === day
              && row.date <= dateISO);
            const diagnostic = evaluateAdaptiveLift(state, {
              program,
              // The next planned week may not exist in storage yet (or may be
              // archived with the activation), so carry the receipt's own
              // activation/program identity explicitly. Otherwise the evaluator
              // falls back to the ACTIVE ids and filters out an archived session.
              programId: wd.programId || nextSlot.programId,
              activationId: wd.activationId || nextSlot.activationId,
              weekKey: nextSlot.weekKey,
              day,
              liftName: name,
              target: nextSlot.target,
              date: nextSlot.date,
              setupId: receiptSetupId,
              occurrences: decisionRows,
            });
            const decision = diagnostic?.adaptiveDecision;
            if (decision && ['load-up', 'rep-up', 'hold', 'reduce-load', 'reduce-assistance', 'review-volume', 'consider-recovery'].includes(decision.action)) {
              next = {
                ...decision,
                rationale: decision.rationale || decision.reason,
                weight: decision.displayedWeight != null ? decision.displayedWeight : '',
                reps: decision.reps == null ? '' : decision.reps,
                summary: decision.summary || '',
              };
            }
          } catch {
            next = null;
          }
        }
      }
    }
    let unifiedRecommendation = null;
    if (program && dateISO && hasCanonicalPlan(program) && wd?.activationId) {
      try {
        const nextDate = addDaysISO(dateISO, 1);
        const recResult = recommendationForLift(state, program, {
          weekKey: week, dayKey: day, liftName: name,
          sessionDate: nextDate,
          sessionOccurrenceId: `ses_recap_${String(week).replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'week'}_${day}_${String(name).replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'lift'}`,
          unit: weightUnit,
        });
        if (recResult.ok && recResult.recommendation) {
          unifiedRecommendation = recResult.recommendation;
          const rec = unifiedRecommendation;
          const summary = recommendationTargetText(rec, { unit: weightUnit });
          next = {
            action: rec.legacy?.progression?.action || 'hold',
            weight: rec.targets?.find((target) => target.isAnchor)?.loadKg != null
              ? Number(fromCanonicalWeight(rec.targets.find((target) => target.isAnchor).loadKg, weightUnit)) : '',
            reps: rec.targets?.find((target) => target.isAnchor)?.reps ?? '',
            summary: rec.status === 'needs-input' && /baseline/i.test(String(rec.fallback || rec.rule || ''))
              ? 'Baseline — no change yet'
              : `${recommendationActionLabel(rec)} · ${summary}`,
            rationale: recommendationExplanationText(rec),
            status: rec.status,
            recommendationId: rec.recommendationId || null,
          };
        }
      } catch (error) { console.warn('Recap recommendation failed:', error); }
    }
    const previous = (priorRow?.workingSets || []).slice(0, 4).map((set) => {
      const prior = {
        w: parseFloat(set?.w) || 0,
        r: parseInt(set?.r, 10) || 0,
        mode: setModeOf(set),
        sec: Number(set?.sec) || 0,
        dist: Number(set?.dist) || 0,
        loadMode: set?.calc?.loadMode || resolvedLoadMode(set, name),
        bw: set?.bw,
        band: set?.band,
        assistKg: set?.assistKg,
      };
      if (set?.calcVersion === 2 && set?.calc) prior.calc = set.calc;
      if (set?.sides && typeof set.sides === 'object') prior.sides = set.sides;
      return prior;
    });

    const liftEntry = {
      name, sets: done.length, reps: liftReps, volume: Math.round(liftVol), partialVolume: Math.round(liftPartialVol),
      partialSets: partialDone.length, warmupSets: sets.filter((set) => isWarmupSet(set) && isCompletedSet(set)).length,
      warmupVolume: Math.round(liftWarmupVol), structuredSets: liftStructuredSets, structuredSegments: liftStructuredSegments,
      shape, topSet, topShape, e1rm: Math.round(bestE1), pr, prKinds, e1rmPr,
      setList, previous, next,
    };
    Object.defineProperty(liftEntry, 'weekKey', { value: String(week), enumerable: false });
    Object.defineProperty(liftEntry, 'dayKey', { value: day, enumerable: false });
    if (unifiedRecommendation) {
      Object.defineProperty(liftEntry, 'recommendation', { value: unifiedRecommendation, enumerable: false });
      Object.defineProperty(liftEntry, 'recommendationId', { value: unifiedRecommendation.recommendationId || null, enumerable: false });
    }
    lifts.push(liftEntry);
  }
  // Order the lifts the way the session was PERFORMED, not by tonnage. The
  // volume sort put the biggest lift first, so the recap disagreed with the
  // workout the athlete actually did. `liftOrder` is the cockpit's own order
  // (program seeding, drag reorder, swap) and is the only stable record of it:
  // sets carry no completion timestamp. Lifts missing from it keep their stored
  // insertion order after the known ones (Array#sort is stable).
  const liftOrder = Array.isArray(wd?.liftOrder?.[day]) ? wd.liftOrder[day] : [];
  const orderIndex = (name) => {
    const index = liftOrder.indexOf(name);
    return index === -1 ? liftOrder.length : index;
  };
  lifts.sort((a, b) => orderIndex(a.name) - orderIndex(b.name));
  // ONE credit owner: the map, the recap bar list and analytics all read the
  // same reducer. It excludes warm-ups and invalid completed sets.
  const muscleMap = buildSessionMuscles(activityKind === 'run' ? {} : dayLifts);
  const muscles = muscleMap.muscles;

  // ── Run / walk ──
  let runOut = null;
  const runDist = run ? (parseFloat(run.dist) || 0) : 0;
  if (run && (runDist > 0 || run.time)) {
    const sessionCount = sessionId ? 1 : runSummary.sessionCount || 1;
    runOut = {
      sessionId: sessionCount === 1 ? run.sessionId || null : null,
      sessionCount,
      type:    run.type === 'walk' ? 'walk' : 'run',
      name:    sessionCount > 1 ? (run.type === 'walk' ? 'Walks' : 'Runs and walks') : String(run.name || '').trim(),
      distKm:  runDist,
      time:    run.time || '',
      pace:    pacePerKm(runDist, run.time),
      rpe:     run.rpe || '',
      avgHR:   run.avgHR || '',
      maxHR:   run.maxHR || '',
      cadence: (() => {
        const value = storedRunCadence(run);
        return value == null ? '' : String(Math.round(value));
      })(),
      elev:    run.elev || '',
      descent: run.descent || '',
      cals:    run.cals || '',
      te:      run.trainingEffect || run.te || '',
      hrZones: Array.isArray(run.hrZones) ? run.hrZones : null,
      splits:  sessionCount === 1 && Array.isArray(run.splits) ? run.splits : [],
      gpsQuality: sanitizeGpsQuality((sessionId || runSummary.sessionCount === 1) ? run.gpsQuality : null),
    };
  }

  const types = [];
  const hasStrengthWork = workingSets > 0 || partialTonnage > 0 || hasGymStats;
  if (hasStrengthWork) types.push('gym');
  if (runOut) types.push(runOut.type);
  const blueprint = program?.days?.[day];
  const strengthBase = wd.sessionTitle || strengthSessionTitle(blueprint?.title, blueprint, runOut?.type === 'run') || 'Strength workout';
  const strengthKey = strengthActivityKey(week, day, wd.sessionId || null);
  let title;
  if (hasStrengthWork) {
    title = resolveActivityTitle(state, strengthKey, strengthBase);
  } else {
    const runBase = (!hasStrengthActivity(wd, day) && runOut?.sessionCount === 1 && wd.sessionTitle) || runOut?.name || (runOut?.type === 'walk' ? 'Walk' : 'Run');
    const runList = runSessionsForDay(wd, day);
    let runKey = null;
    if (sessionId) {
      const idx = runList.findIndex((entry) => entry?.sessionId === sessionId);
      runKey = runActivityKey(week, day, sessionId, idx >= 0 ? idx : 0);
    } else if (runList.length === 1) {
      runKey = runActivityKey(week, day, runList[0]?.sessionId || null, 0);
    }
    title = runKey ? resolveActivityTitle(state, runKey, runBase) : runBase;
  }

  // The workout note is stored once, in week.notes[day], and written by both the
  // cockpit and the finish sheet. It is a STRENGTH note: a run-only detail leaves
  // it blank, and a run detail on a MIXED date must not borrow the strength note
  // just because the same date also has gym stats. Run notes are a separate field
  // on the run session (`runs[].notes` / runSessions), owned by the run surface.
  const notes = activityKind !== 'run' && hasStrengthWork
    ? String(wd.notes?.[day] || '').trim()
    : '';

  // A5: session-level comparison with the last time this same workout was done.
  // Per-lift Last time stays where it is; this answers the bigger question.
  const bestE1rm = lifts.reduce((max, lift) => Math.max(max, lift.e1rm || 0), 0);
  const prCount = lifts.reduce((count, lift) => count + (lift.prKinds?.length || 0), 0);
  const comparison = buildSessionComparison(state, week, day, {
    dateISO,
    volume: Math.round(tonnage),
    sets: workingSets,
    bestE1rm,
    prs: prCount,
  });

  // Linked Garmin/sensor enrichment is derived from the one canonical recording
  // and authoritative logged workout; absence remains quiet.
  let garmin = null;
  try {
    const recapKind = activityKind === 'run' || (!workingSets && runOut) ? 'run' : (workingSets > 0 || hasGymStats ? 'strength' : null);
    garmin = buildRecapGarminSummary(state, week, day, { sessionId, kind: recapKind });
  } catch (_) { garmin = null; }

  // Explicit session context markers travel with the occurrence only. They
  // label the record; they are never medical conclusions.
  const contextBadges = [];
  {
    const sessionsById = wd?.sessions && typeof wd.sessions === 'object' ? wd.sessions : {};
    const matchingContexts = Object.entries(wd?.sessionContexts || {})
      .filter(([id, ctx]) => ctx && typeof ctx === 'object' && sessionsById[id]?.dayKey === day)
      .map(([, ctx]) => ctx);
    if (matchingContexts.some((ctx) => ctx.reducedTraining === true)) contextBadges.push('Reduced training');
    if (matchingContexts.some((ctx) => ctx.adapted === true) || wd?.sessionAdaptations?.[day]) contextBadges.push('Adapted');
    if (matchingContexts.some((ctx) => ctx.deload === true)) contextBadges.push('Deload');
  }

  // Insights are NOT hand-rolled here — they come from the shared insight
  // engine (see insightsForSession), so there's one source of truth. This
  // builder only assembles the session's factual summary.
  return {
    title, dateISO, types, notes,
    tonnage: Math.round(tonnage), partialTonnage: Math.round(partialTonnage), workingSets, warmupSets, totalReps,
    duration: formatSessionDuration(gymStats.time), gymRpe,
    gymHR: gymStats.avgHR || '', gymMaxHR: gymStats.maxHR || '',
    gymCals: gymStats.cals || '', gymTE: gymStats.trainingEffect || gymStats.te || '',
    weightUnit, distanceUnit, hasGymStats,
    lifts, muscles, muscleMap, run: runOut,
    comparison, garmin, contextBadges,
    empty: workingSets === 0 && partialTonnage === 0 && !runOut && !hasGymStats,
  };
}

// ── Rendering ──
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function fmtDate(iso) {
  if (!iso) return 'Session';
  const d = new Date(`${iso}T12:00:00`);
  if (isNaN(d)) return iso;
  return `${DOW[d.getDay()]}, ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
}

function typeBadge(t) {
  const map = {
    gym: ['dumbbell', 'Strength', '#60a5fa'],
    run: ['run', 'Run', '#f472b6'],
    walk: ['walk', 'Walk', '#34d399'],
  };
  const [name, label, color] = map[t] || ['info', t, '#94a3b8'];
  return `<span class="recap-badge" style="--c:${color}">${icon(name, { size: 14 })} ${esc(String(label))}</span>`;
}

function statTile(label, value) {
  if (value === '' || value == null) return '';
  return `<div class="recap-stat"><span class="recap-stat__v">${value}</span><span class="recap-stat__l">${label}</span></div>`;
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function displayLoad(kg, unit) {
  return Math.round((fromCanonicalWeight(kg, unit) ?? 0) * 100) / 100;
}
function recapSet(set, unit) {
  const sides = set?.sides && typeof set.sides === 'object'
    ? Object.fromEntries(['left', 'right'].map((key) => {
      const side = set.sides[key];
      if (!side || typeof side !== 'object') return [key, side];
      return [key, {
        ...side,
        ...(side.w != null && side.w !== '' ? { w: displayLoad(side.w, unit) } : {}),
        ...(side.assistKg != null && side.assistKg !== '' ? { assistKg: displayLoad(side.assistKg, unit) } : {}),
      }];
    }))
    : undefined;
  return setSummary({
    ...set,
    ...(sides ? { sides } : {}),
    w: displayLoad(set.w, unit),
    ...(set.assistKg != null && set.assistKg !== '' ? { assistKg: displayLoad(set.assistKg, unit) } : {}),
  }, unit);
}

function fmtPace(secs) {
  if (!secs || secs <= 0) return '—';
  return formatPaceClock(secs);
}

const ZONE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#f97316', '#ef4444'];
function _comparisonBasis(c) {
  if (!c || c.setsMatch !== false) return '';
  if (c.partialSide === 'current') {
    return `Partial session · ${c.currentSets} of ${c.previousSets} ${plural(c.previousSets, 'set')} logged`;
  }
  return `Previous session was partial · ${c.currentSets} vs ${c.previousSets} ${plural(c.previousSets, 'set')} last time`;
}

function _comparisonLine(r) {
  const c = r.comparison;
  if (!c) return '';
  const unit = r.weightUnit || 'kg';
  const show = (stored) => Math.round(fromCanonicalWeight(stored, unit) ?? 0);
  const signed = (value, suffix) => `${value > 0 ? '+' : ''}${value}${suffix}`;
  const basis = _comparisonBasis(c);
  const parts = [];
  if (basis) parts.push(basis);
  parts.push(`${signed(show(c.volumeDelta), ' ' + unit)} volume${c.volumePct != null ? ` (${signed(c.volumePct, '%')})` : ''}`);
  if (c.setsDelta !== 0) parts.push(`${signed(c.setsDelta, '')} set${Math.abs(c.setsDelta) === 1 ? '' : 's'}`);
  if (c.bestDelta != null && c.bestDelta !== 0) parts.push(`best ${signed(show(c.bestDelta), ' ' + unit)}`);
  if (c.prs > 0) parts.push(`${c.prs} PR${c.prs === 1 ? '' : 's'}`);
  const matched = c.setsMatch !== false;
  const up = matched && (c.volumeDelta > 0 || (c.bestDelta != null && c.bestDelta > 0));
  const down = matched && c.volumeDelta < 0 && (c.bestDelta == null || c.bestDelta <= 0);
  const tone = up ? 'is-up' : down ? 'is-down' : '';
  return `<div class="recap-compare ${tone}">
    <span class="recap-compare__label">vs last time · ${esc(fmtDate(c.previousDate))}</span>
    <span class="recap-compare__body">${esc(parts.join(' · '))}</span>
  </div>`;
}

function _summaryTiles(r) {
  const unit = r.weightUnit || 'kg';
  const distUnit = r.distanceUnit || 'km';
  return [
    r.tonnage > 0 ? statTile('Volume', `${Math.round(fromCanonicalWeight(r.tonnage, unit) ?? 0).toLocaleString()} ${unit}`) : '',
    r.partialTonnage > 0 ? statTile('Partial-side work', `${Math.round(fromCanonicalWeight(r.partialTonnage, unit) ?? 0).toLocaleString()} ${unit}`) : '',
    r.workingSets > 0 ? statTile('Working sets', r.workingSets) : '',
    r.warmupSets > 0 ? statTile('Warm-ups', r.warmupSets) : '',
    r.duration ? statTile('Duration', r.duration) : '',
    r.gymRpe ? statTile('Gym RPE', `${r.gymRpe}/10`) : '',
    r.gymHR ? statTile('Avg HR', `${r.gymHR} bpm`) : '',
    r.gymCals ? statTile('Calories', r.gymCals) : '',
    r.gymTE ? statTile('Training effect', r.gymTE) : '',
    r.run ? statTile('Distance', r.run.distKm > 0 ? formatRunDistance(r.run.distKm, distUnit) : '') : '',
    r.run ? statTile('Pace', formatRunPace(r.run.pace, distUnit)) : '',
    r.run ? statTile('Run time', r.run.time) : '',
    r.run && r.run.avgHR ? statTile('Avg HR', `${r.run.avgHR} bpm`) : '',
    r.run?.gpsQuality ? statTile('GPS quality', esc(r.run.gpsQuality.confidence)) : '',
  ].join('');
}

function _liftSummaryRows(r) {
  const unit = r.weightUnit || 'kg';
  return r.lifts.map((l) => {
    const previous = Array.isArray(l.previous) && l.previous.length
      ? `<div class="recap-lift__prev">Last time: ${l.previous
        .map((set) => recapSet(set, unit)).join(' · ')}</div>`
      : '';
    const nextText = l.next
      ? (l.next.summary || `${displayLoad(l.next.weight, unit)} ${unit}${l.next.reps !== '' && l.next.reps != null ? ` × ${l.next.reps}` : ''}`)
      : '';
    const next = l.next
      ? `<div class="recap-lift__next">Next time: <b>${esc(nextText)}</b>${l.next.rationale ? `<small>${esc(l.next.rationale)}</small>` : ''}${l.recommendation ? ` <button type="button" class="cockpit-why-btn" data-action="open-recap-target-why" data-lift="${esc(l.name)}" data-week="${esc(String(l.weekKey || ''))}" data-day="${esc(l.dayKey || '')}">Why</button>` : ''}</div>`
      : (l.recommendation ? `<div class="recap-lift__next"><button type="button" class="cockpit-why-btn" data-action="open-recap-target-why" data-lift="${esc(l.name)}" data-week="${esc(String(l.weekKey || ''))}" data-day="${esc(l.dayKey || '')}">Why this target</button></div>` : '');
    const liftVolumeText = Math.round(fromCanonicalWeight(l.volume, unit) ?? 0);
    return `
    <div class="recap-lift">
      <div class="recap-lift__name">${esc(l.name)}${_prBadges(l)}<span class="recap-lift__volume">${liftVolumeText > 0 ? `${liftVolumeText.toLocaleString()} ${unit} volume` : ''}</span></div>
      <div class="recap-lift__detail">
        ${l.topSet
          ? (Number(l.topSet.assistKg) > 0 && l.topSet.loadMode === 'assisted'
            ? `Assist ${displayLoad(l.topSet.assistKg, unit)} ${unit} × ${l.topSet.r}`
            : l.topSet.loadMode === 'banded' && Number(l.topSet.w) > 0
              ? `${displayLoad(l.topSet.w, unit)} ${unit} band × ${l.topSet.r}`
              : l.topSet.loadMode === 'weighted' && Number(l.topSet.w) > 0
                ? `${displayLoad(l.topSet.w, unit)} ${unit} × ${l.topSet.r}`
                : `${l.topSet.r} ${plural(l.topSet.r, 'rep')}`)
          : l.topShape
            ? `${l.topShape.weight > 0 ? `${displayLoad(l.topShape.weight, unit)} ${unit} · ` : ''}best ${l.topShape.mode === SET_MODE.TIME ? formatDuration(l.topShape.value) : `${formatDistance(l.topShape.value)}m`}`
            : `${l.sets} ${plural(l.sets, 'set')}`}
        ${l.e1rm > 0 ? `<span class="recap-lift__e1rm">est. 1RM ${Math.round(fromCanonicalWeight(l.e1rm, unit) ?? 0)} ${unit}</span>` : ''}
      </div>
      ${previous}
      ${next}
    </div>`;
  }).join('');
}

// One badge per record kind the session actually earned. The label names the
// shape ("Hold PR", "Carry PR", "Rep PR") so a 60-second plank is never read as
// a 1RM trophy; an e1RM keeps the plain "PR" it has always used. Rep records can
// exist at several loads but remain ONE badge: the heaviest earned bucket is
// shown, because repeating "Rep PR" four times is noise.
function _preferredKindEntries(l) {
  const kinds = Array.isArray(l.prKinds) ? l.prKinds : [];
  const byKind = new Map();
  for (const entry of kinds) {
    const current = byKind.get(entry.kind);
    if (!current || (entry.kind === 'reps' && Number(entry.load) > Number(current.load))) {
      byKind.set(entry.kind, entry);
    }
  }
  return [...byKind.values()];
}

function _prBadges(l) {
  const kinds = Array.isArray(l.prKinds) ? l.prKinds : [];
  if (!kinds.length) return l.pr ? ' <span class="recap-pr" title="New estimated 1RM best">🏆 PR</span>' : '';
  return _preferredKindEntries(l).map((entry) => {
    return `<span class="recap-pr" title="${esc(entry.title || 'New record')}">🏆 ${esc(entry.label || prKindLabel(entry.kind))}</span>`;
  }).join(' ');
}

function _prPlain(l) {
  const kinds = Array.isArray(l.prKinds) ? l.prKinds : [];
  if (!kinds.length) return l.pr ? 'PR' : '';
  return _preferredKindEntries(l).map((entry) => entry.label || prKindLabel(entry.kind)).join(' · ');
}

// Pace-per-km bar chart: bar length relative to the fastest split, coloured by
// pace zone. Falls back to plain rows if no per-km times exist.
function _paceChart(r, thresholdSec) {
  if (!r.run || !r.run.splits.length) return '';
  const paces = r.run.splits.map((s, i) => ({ km: s.lap ?? i + 1, secs: parseFloat(s.time) || 0 }));
  const timed = paces.filter((p) => p.secs > 0);
  if (!timed.length) {
    return `<div class="recap-splits">${paces.map((p) =>
      `<div class="recap-split"><span>${p.km} km</span><span>—</span></div>`).join('')}</div>`;
  }
  const fastest = Math.min(...timed.map((p) => p.secs));
  return `<div class="recap-pacechart">${paces.map((p) => {
    const pct = p.secs > 0 ? Math.max(12, Math.round((fastest / p.secs) * 100)) : 0;
    const col = p.secs > 0 ? paceZoneColour(p.secs, thresholdSec) : '#334155';
    return `<div class="recap-pacerow">
      <span class="recap-pacerow__km">${p.km}</span>
      <span class="recap-pacerow__track"><span class="recap-pacerow__bar" style="width:${pct}%;background:${col}"></span></span>
      <span class="recap-pacerow__val">${fmtPace(p.secs)}</span>
    </div>`;
  }).join('')}</div>`;
}

// ── Breakdown helpers ──
function _setTag(s) {
  if (s.warmup || s.type === 'W') return '<span class="rc-set__tag rc-set__tag--w">warm</span>';
  if (s.type === 'D') return '<span class="rc-set__tag rc-set__tag--d">drop</span>';
  if (s.failure) return '<span class="rc-set__tag rc-set__tag--f">failure</span>';
  if (s.type === 'F') return '<span class="rc-set__tag rc-set__tag--f">amrap</span>';
  return '';
}
function _liftSetGrid(r) {
  const unit = r.weightUnit || 'kg';
  return r.lifts.map((l) => {
    let mrsN = 0; // number MRS rows in completed order (MRS 1, MRS 2)
    const rows = l.setList.map((s, i) => {
      const tag = (!s.warmup && s.role) ? jtStoredRoleTag(s, s.role === 'mrs' ? ++mrsN : 1) : null;
      return `
          <div class="rc-set${s.warmup ? ' rc-set--warm' : ''}">
            <span class="rc-set__n">${i + 1}</span>
            ${tag ? `<span class="rc-set__role rc-set__role--${esc(tag.role)}" data-set-role="${esc(tag.role)}">${esc(tag.label)}</span>` : ''}
            <span class="rc-set__wr">${recapSet(s, unit)}</span>
            ${_setTag(s)}
            ${s.rir != null ? `<span class="rc-set__rir">RIR ${s.rir}</span>` : ''}
            ${s.vol > 0 ? `<span class="rc-set__vol">${Math.round(fromCanonicalWeight(s.vol, unit) ?? 0).toLocaleString()} ${unit}</span>` : ''}
            ${s.note ? `<span class="rc-set__note">${esc(s.note)}</span>` : ''}
          </div>`;
    }).join('');
    const liftVolume = Math.round(fromCanonicalWeight(l.volume, unit) ?? 0);
    return `
    <div class="rc-exercise">
      <div class="rc-exercise__head">
        <span class="rc-exercise__name">${esc(l.name)}${l.pr ? ` 🏆 ${esc(_prPlain(l))}` : ''}</span>
        <span class="rc-exercise__meta">${l.sets} ${l.sets === 1 ? 'set' : 'sets'}${l.shape === SET_MODE.TIME ? ' · timed holds' : l.shape === SET_MODE.DISTANCE ? ' · carries' : ` · ${l.reps} ${plural(l.reps, 'rep')}${liftVolume > 0 ? ` · ${liftVolume.toLocaleString()} ${unit}` : ''}`}</span>
      </div>
      <div class="rc-sets">${rows}</div>
    </div>`;
  }).join('');
}
function _sessionTotals(r) {
  const unit = r.weightUnit || 'kg';
  const tiles = [
    r.workingSets > 0 ? statTile('Working sets', r.workingSets) : '',
    r.warmupSets > 0 ? statTile('Warm-ups', r.warmupSets) : '',
    r.totalReps > 0 ? statTile('Reps', r.totalReps) : '',
    r.tonnage > 0 ? statTile('Volume', `${Math.round(fromCanonicalWeight(r.tonnage, unit) ?? 0).toLocaleString()} ${unit}`) : '',
    r.partialTonnage > 0 ? statTile('Partial-side work', `${Math.round(fromCanonicalWeight(r.partialTonnage, unit) ?? 0).toLocaleString()} ${unit}`) : '',
    r.duration ? statTile('Duration', r.duration) : '',
    r.gymHR ? statTile('Avg HR', `${r.gymHR} bpm`) : '',
    r.gymMaxHR ? statTile('Max HR', `${r.gymMaxHR} bpm`) : '',
    r.gymCals ? statTile('Calories', r.gymCals) : '',
    r.gymTE ? statTile('Training effect', r.gymTE) : '',
  ].join('');
  return tiles ? `<div class="recap-stats">${tiles}</div>` : '';
}
function _muscleBar(r) {
  if (!r.muscles || !r.muscles.length) return '';
  const max = Math.max(...r.muscles.map((m) => m.credit)) || 1;
  return `<div class="rc-muscles">${r.muscles.slice(0, 8).map((m) => `
    <div class="rc-muscle">
      <span class="rc-muscle__lbl">${esc(String(m.label).replace(/_/g, ' '))}</span>
      <span class="rc-muscle__track"><span class="rc-muscle__bar" style="width:${Math.round((m.credit / max) * 100)}%"></span></span>
      <span class="rc-muscle__v">${m.credit % 1 === 0 ? m.credit : m.credit.toFixed(1)}</span>
    </div>`).join('')}</div>`;
}
function _hrZoneBar(r) {
  const z = r.run && r.run.hrZones;
  if (!z || !z.some((v) => v > 0)) return '';
  const fmtZ = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : `${Math.round(s)}s`);
  return `
    <div class="recap-section-title">Heart-rate zones</div>
    <div class="rc-hrzbar">${z.map((v, i) => (v > 0 ? `<span class="rc-hrzseg" style="flex:${v};background:${ZONE_COLORS[i]}"></span>` : '')).join('')}</div>
    <div class="rc-hrzlabels">${z.map((v, i) => `<span class="rc-hrzlabel"><b style="color:${ZONE_COLORS[i]}">Z${i + 1}</b> ${v > 0 ? fmtZ(v) : '—'}</span>`).join('')}</div>`;
}
function _runTilesFull(r) {
  if (!r.run) return '';
  const run = r.run;
  const tiles = [
    run.avgHR ? statTile('Avg HR', `${run.avgHR} bpm`) : '',
    run.maxHR ? statTile('Max HR', `${run.maxHR} bpm`) : '',
    run.cadence ? statTile('Cadence', `${run.cadence} spm`) : '',
    run.elev ? statTile('Elev gain', `${run.elev} m`) : '',
    run.descent ? statTile('Elev loss', `${run.descent} m`) : '',
    run.te ? statTile('Training effect', run.te) : '',
    run.cals ? statTile('Calories', run.cals) : '',
    run.rpe ? statTile('RPE', `${run.rpe}/10`) : '',
  ].join('');
  return tiles ? `<div class="recap-stats">${tiles}</div>` : '';
}
function _splitTableFull(r, thresholdSec) {
  if (!r.run || !r.run.splits.length) return '';
  const rows = r.run.splits.map((s, i) => {
    const secs = parseFloat(s.time) || 0;
    const col = secs > 0 ? paceZoneColour(secs, thresholdSec) : '#334155';
    return `<div class="rc-split">
      <span class="rc-split__km">${s.lap ?? i + 1}</span>
      <span class="rc-split__pace" style="color:${col}">${fmtPace(secs)}</span>
      <span class="rc-split__hr">${s.avgHR ? `${s.avgHR} bpm` : '—'}</span>
    </div>`;
  }).join('');
  return `<div class="recap-section-title">Splits</div>
    <div class="rc-splittable"><div class="rc-split rc-split--head"><span>KM</span><span>Pace</span><span>Avg HR</span></div>${rows}</div>`;
}

function _gpsQualityAudit(r) {
  const q = r.run?.gpsQuality;
  if (!q) return '';
  const label = q.confidence.charAt(0).toUpperCase() + q.confidence.slice(1);
  const removed = q.distanceRemovedKm > 0 ? `${q.distanceRemovedKm.toFixed(3)} km removed` : 'No distance removed';
  const accuracy = q.avgAccuracyM == null ? '—' : `${q.avgAccuracyM.toFixed(1)} m`;
  const note = q.confidence === 'high'
    ? 'The saved distance passed the route-quality checks cleanly.'
    : (q.confidence === 'medium'
      ? 'The saved distance is usable, with some GPS fixes filtered.'
      : 'Review this result cautiously; the GPS evidence was limited or noisy.');
  return `<div class="recap-section-title">GPS quality audit</div>
    <div class="recap-quality recap-quality--${esc(q.confidence)}">
      <div class="recap-quality__head"><strong>${esc(label)} confidence</strong><span>${esc(removed)}</span></div>
      <div class="recap-quality__meta">${q.acceptedPointCount} accepted · ${q.rejectedPointCount} filtered · ${q.segmentBreaks} segment breaks · ${esc(accuracy)} avg accuracy</div>
      <div class="recap-quality__note">${esc(note)}</div>
    </div>`;
}

// The Studio finish experience is a receipt, not a second analytics engine.
// History keeps its own navigation and compact version of this same model.
function _studioMetric(label, value) {
  return value !== '' && value != null ? `<div><span>${esc(label)}</span><strong>${esc(value)}</strong></div>` : '';
}

function _studioRecordValue(entry, value, unit) {
  if (entry.kind === 'hold') return formatDuration(value);
  if (entry.kind === 'carry') return `${formatDistance(value)} m`;
  if (entry.kind === 'reps') return `${value} ${plural(value, 'rep')} at ${displayLoad(entry.load, unit)} ${unit}`;
  return `${Math.round(displayLoad(value, unit) * 10) / 10} ${unit}`;
}

function _recapGarminHTML(r) {
  const g = r.garmin;
  if (!g) return '';
  if (g.waiting) {
    return `<div class="recap-garmin-waiting studio-recap-next" role="status"><span>Garmin recording</span><strong>Waiting for Garmin</strong><small>${esc(g.copy || 'It will link automatically when it arrives.')}</small></div>`;
  }
  if (!g.linked) return '';
  const unit = r.weightUnit || 'kg';
  const strength = g.strength;
  const strengthRows = strength ? [
    strength.exercises?.length ? `<span><small>Exercises</small><strong>${esc(strength.exercises.length)}</strong></span>` : '',
    strength.workingSets ? `<span><small>Working sets</small><strong>${esc(strength.workingSets)}</strong></span>` : '',
    strength.volume > 0 ? `<span><small>Volume</small><strong>${esc(`${Math.round(fromCanonicalWeight(strength.volume, unit) ?? 0).toLocaleString()} ${unit}`)}</strong></span>` : '',
    strength.avgRir != null ? `<span><small>Avg RIR</small><strong>${esc(Number(strength.avgRir).toFixed(1))}</strong></span>` : '',
  ].filter(Boolean).join('') : '';
  const sensorRows = [
    g.avgHR != null ? `<span><small>Avg HR</small><strong>${esc(`${Math.round(g.avgHR)} bpm`)}</strong></span>` : '',
    g.maxHR != null ? `<span><small>Max HR</small><strong>${esc(`${Math.round(g.maxHR)} bpm`)}</strong></span>` : '',
    g.calories != null ? `<span><small>${esc(g.caloriesLabel || 'Calories')}</small><strong>${esc(`${Math.round(g.calories)} kcal`)}</strong></span>` : '',
    g.aerobicTrainingEffect != null ? `<span><small>Aerobic TE</small><strong>${esc(Number(g.aerobicTrainingEffect).toFixed(1))}</strong></span>` : '',
    g.anaerobicTrainingEffect != null ? `<span><small>Anaerobic TE</small><strong>${esc(Number(g.anaerobicTrainingEffect).toFixed(1))}</strong></span>` : '',
  ].filter(Boolean).join('');
  return `<section class="recap-garmin-linked" aria-label="${esc(g.sourceLabel)}">
    <div class="recap-garmin-linked__head"><span>${esc(g.sourceLabel)}</span>${g.deviceLabel ? `<small>${esc(g.deviceLabel)}</small>` : ''}</div>
    ${strengthRows ? `<div class="recap-garmin-linked__grid">${strengthRows}</div>` : ''}
    ${sensorRows ? `<div class="recap-garmin-linked__grid recap-garmin-linked__grid--sensor">${sensorRows}</div>` : ''}
    <p class="recap-garmin-linked__note">Open this workout in History for the physiological timeline${strength && !g.hasSetTimestamps ? ' (set timing was not captured for this workout)' : ''}.</p>
  </section>`;
}

function _studioSummary(r, insights, thresholdSec, options) {
  const unit = r.weightUnit;
  const strength = r.types.includes('gym');
  const volume = Math.round(fromCanonicalWeight(r.tonnage, unit) ?? 0).toLocaleString();
  const distance = r.run?.distKm > 0 ? formatRunDistance(r.run.distKm, r.distanceUnit) : '';
  const records = r.lifts.flatMap(l => (l.prKinds || []).map(entry => ({ name: l.name, entry })));
  const partialVolume = Math.round(fromCanonicalWeight(r.partialTonnage || 0, unit) ?? 0).toLocaleString();
  const hero = r.tonnage > 0 ? ['Training volume', `${volume} ${unit}`]
    : r.workingSets > 0 ? ['Working sets', r.workingSets]
    : (r.partialTonnage || 0) > 0 ? ['Partial-side work', `${partialVolume} ${unit}`]
    : distance ? ['Distance', distance]
    : r.duration || r.run?.time ? ['Duration', r.duration || r.run?.time] : ['Session', 'Recorded'];
  const metrics = [
    strength && hero[0] !== 'Working sets' && r.workingSets ? _studioMetric('Working sets', r.workingSets) : '',
    r.warmupSets ? _studioMetric('Warm-ups', r.warmupSets) : '',
    (r.partialTonnage || 0) > 0 && hero[0] !== 'Partial-side work' ? _studioMetric('Partial-side work', `${partialVolume} ${unit}`) : '',
    r.duration && hero[0] !== 'Duration' ? _studioMetric('Strength time', r.duration) : '',
    r.workingSets ? _studioMetric('Exercises', r.lifts.length) : '',
    r.workingSets ? _studioMetric('Records', records.length) : '',
    distance && hero[0] !== 'Distance' ? _studioMetric('Distance', distance) : '',
    r.run?.time && !(hero[0] === 'Duration' && !r.duration) ? _studioMetric('Run time', r.run.time) : '',
    r.run?.pace ? _studioMetric('Pace', formatRunPace(r.run.pace, r.distanceUnit)) : '',
  ].join('');
  const c = r.comparison;
  const signed = n => `${n > 0 ? '+' : ''}${n}`;
  const comparisonBasis = _comparisonBasis(c);
  const comparison = c ? `<div class="studio-recap-compare"><span>Compared with ${esc(fmtDate(c.previousDate))}${comparisonBasis ? ` · ${esc(comparisonBasis)}` : ''}</span><strong>${esc(signed(Math.round(fromCanonicalWeight(c.volumeDelta, unit) ?? 0)))} ${esc(unit)} volume${c.volumePct != null ? ` (${esc(signed(c.volumePct))}%)` : ''} · ${esc(signed(c.setsDelta))} ${plural(Math.abs(c.setsDelta), 'set')}</strong></div>` : '';
  const recordSection = records.length ? `<section class="studio-recap-records"><h3>${records.length} personal ${plural(records.length, 'record')}</h3>${records.map(({ name, entry }) => `<div class="studio-recap-record"><div><strong>${esc(name)}</strong><span>${esc(entry.title)}</span></div><div><strong>${esc(_studioRecordValue(entry, entry.value, unit))}</strong><span>Previous ${esc(_studioRecordValue(entry, entry.previousBest, unit))}</span></div></div>`).join('')}</section>` : '';
  const lifts = r.lifts.map(l => {
    const working = l.setList.filter(s => s.working);
    const previous = l.previous.length ? `<div class="studio-recap-lift__last"><span>Last time</span><span>${esc(l.previous.map(s => recapSet(s, unit)).join(' · '))}</span></div>` : '';
    const nextText = l.next
      ? (l.next.summary || `${displayLoad(l.next.weight, unit)} ${unit}${l.next.reps !== '' && l.next.reps != null ? ` × ${l.next.reps}` : ''}`)
      : '';
    const next = l.next ? `<div class="studio-recap-lift__next"><span>Next time</span><strong>${esc(nextText)}</strong>${l.next.rationale ? `<small>${esc(l.next.rationale)}</small>` : ''}${l.recommendation ? ` <button type="button" class="cockpit-why-btn" data-action="open-recap-target-why" data-lift="${esc(l.name)}" data-week="${esc(String(l.weekKey || ''))}" data-day="${esc(l.dayKey || '')}">Why</button>` : ''}</div>` : (l.recommendation ? `<div class="studio-recap-lift__next"><button type="button" class="cockpit-why-btn" data-action="open-recap-target-why" data-lift="${esc(l.name)}" data-week="${esc(String(l.weekKey || ''))}" data-day="${esc(l.dayKey || '')}">Why this target</button></div>` : '');
    // Group consecutive identical completed working sets without dropping any.
    const groups = [];
    working.forEach(set => {
      const label = recapSet(set, unit);
      const last = groups[groups.length - 1];
      if (last?.label === label) last.count++;
      else groups.push({ label, count: 1 });
    });
    return `<div class="studio-recap-lift"><div class="studio-recap-lift__heading"><h4>${esc(l.name)}</h4><span>${l.sets} ${plural(l.sets, 'set')}</span></div><div class="studio-recap-lift__sets">${groups.map(({ label, count }) => `<span>${esc(label)}${groups.length > 1 && count > 1 ? ` <small>× ${count} ${plural(count, 'set')}</small>` : ''}</span>`).join('')}</div>${previous}${next}</div>`;
  }).join('');
  const map = r.muscleMap?.hasData ? `<details class="recap-map-fold"><summary>Muscle map<span>${esc((r.muscleMap.top || []).slice(0, 3).map(m => m.label).join(', '))}</span></summary>${muscleHeatmapHTML(r.muscleMap, { label: 'Muscles worked', caption: "Share of this session's work" })}</details>` : '';
  const run = r.run && r.run.distKm > 0 ? (r.run.sessionCount > 1 ? '<div class="recap-no-route">See each activity in History for its individual route.</div>' : r.run.splits?.length || r.run.gpsQuality ? '<div id="recapMapContainer" class="recap-map"></div>' : '<div class="recap-no-route">No GPS route recorded for this run.</div>') : '';
  const schedule = options.schedule;
  const next = schedule?.plannedCount ? `<section class="studio-recap-next"><span>This week · ${schedule.finishedCount} of ${schedule.plannedCount} planned days finished</span><strong>${schedule.nextPlanned ? `Next · ${esc(schedule.nextPlanned.title || 'Planned session')}` : 'No more sessions scheduled this week'}</strong>${schedule.nextPlanned ? `<span>${esc(fmtDate(schedule.nextPlanned.date))}</span>` : ''}</section>` : '';
  return `<section class="studio-recap-hero"><span>${esc(hero[0])}</span><strong>${esc(hero[1])}</strong><div class="studio-recap-metrics">${metrics}</div></section>
    ${_recapGarminHTML(r)}${comparison}${recordSection}
    ${lifts ? `<section class="studio-recap-lifts"><h3>Completed exercises</h3>${lifts}</section>` : ''}${_recapVolumeExplanationHTML(r)}${map}
    ${run}${r.run?.splits.length ? `<div class="recap-section-title">Pace / km</div>${_paceChart(r, thresholdSec)}` : ''}
    ${r.notes ? `<div class="recap-note"><span class="recap-note__label">Workout note</span><span class="recap-note__text">${esc(r.notes)}</span></div>` : ''}
    ${insights.length ? `<details class="recap-map-fold"><summary>Training insights</summary><ul class="recap-insights">${insights.map(i => `<li>${esc(i.text)}</li>`).join('')}</ul></details>` : ''}${next}`;
}

function _recapVolumeModel(r) {
  const unit = r.weightUnit || 'kg';
  const rows = (r.lifts || []).map((l) => ({
    liftName: l.name,
    workingSets: Number(l.sets) || 0,
    partialSets: Number(l.partialSets) || 0,
    warmupSets: Number(l.warmupSets) || 0,
    structuredSets: Number(l.structuredSets) || 0,
    structuredSegments: Number(l.structuredSegments) || 0,
    workingVolumeKg: Number(l.volume) || 0,
    partialVolumeKg: Number(l.partialVolume) || 0,
    warmupVolumeKg: Number(l.warmupVolume) || 0,
    totalReps: Number(l.reps) || 0,
  }));
  const totals = {
    workingSets: Number(r.workingSets) || 0,
    partialSets: rows.reduce((sum, row) => sum + row.partialSets, 0),
    warmupSets: Number(r.warmupSets) || 0,
    structuredWorkingSets: rows.reduce((sum, row) => sum + row.structuredSets, 0),
    workingVolumeKg: Number(r.tonnage) || 0,
    partialVolumeKg: Number(r.partialTonnage) || 0,
    warmupVolumeKg: rows.reduce((sum, row) => sum + row.warmupVolumeKg, 0),
  };
  return {
    unit, rows, totals,
    totalReps: Number(r.totalReps) || 0,
    hasWork: rows.some((row) => row.workingSets + row.partialSets > 0) || totals.workingSets > 0 || totals.partialSets > 0,
  };
}

function _recapVolumeExplanationHTML(r) {
  if (!r || !Array.isArray(r.lifts) || !r.lifts.length) return '';
  if (!r.types?.includes('gym') && !(Number(r.workingSets) > 0) && !(Number(r.partialTonnage) > 0)) return '';
  const model = _recapVolumeModel(r);
  if (!model.hasWork) return '';
  return `<details class="recap-volume-explanation" data-volume-explanation>
    <summary>How working volume is calculated</summary>
    <div class="recap-volume-explanation__body">${volumeExplanationHTML(model, { interactive: false })}</div>
  </details>`;
}

// V2 — Summary (the story + essentials) | Breakdown (every set · muscle focus ·
// full run detail). All from data we already capture — the front got leaner, the
// depth got deeper. `tab` selects which face to render.
export function renderSessionRecapHTML(r, insights = [], thresholdSec = null, tab = 'summary', options = {}) {
  if (r.empty) {
    return `<div class="recap-empty">Nothing logged for this day yet.</div>`;
  }
  // The share row posts `share-workout-card`, which reads the RECAP modal's
  // context. History already owns a share action in its own menu, and reusing
  // this row there would share whatever session the recap last opened — so the
  // caller can opt out.
  const showShareRow = options.share !== false;
  // The share card is e1RM-only by design (a 60-second hold has no weight to
  // draw), so only an e1RM record offers "Share your PR". A hold/carry/rep PR
  // still earns its badge and its place in the lift list.
  const hasShareablePR = (r.lifts || []).some(l => l.e1rmPr === true || (l.pr && l.e1rm > 0 && l.e1rmPr !== false));
  const source = options.provenance
    ? `<div class="activity-detail-source">${esc(options.provenance)}</div>`
    : '';
  const subtitle = options.subtitle
    ? `<p class="recap-subtitle">${esc(options.subtitle)}</p>`
    : '';
  // Detail surfaces (History) supply a quiet action row so Repeat, Share and
  // Edit sit below the date instead of a filled button above it.
  const actions = options.actions
    ? `<div class="recap-actions" role="group" aria-label="Workout actions">${options.actions}</div>`
    : '';
  const title = options.title
    ? `<h2 class="recap-title">${esc(options.title)}</h2>`
    : '';
  const head = options.studio ? `<header class="studio-recap-head"><div class="studio-recap-eyebrow">${options.finished ? 'Workout saved' : 'Session recap'}</div><h2>${esc(r.title)}</h2><p>${esc(fmtDate(r.dateISO))} · ${esc(r.types.map(type => type === 'gym' ? 'Strength' : type === 'walk' ? 'Walk' : 'Run').join(' + '))}${(r.contextBadges || []).length ? ` · ${esc(r.contextBadges.join(' · '))}` : ''}</p></header>` : `
    <div class="recap-head${options.title ? ' recap-head--titled' : ''}">
      ${title}
      <div class="recap-date">${esc(fmtDate(r.dateISO))}</div>
      <div class="recap-badges">${r.types.map(typeBadge).join('')}${(r.contextBadges || []).map((label) => `<span class="recap-context-badge">${esc(label)}</span>`).join('')}</div>
      ${source}
      ${subtitle}
    </div>
    ${actions}
    ${showShareRow ? `<div class="recap-share-row">
      ${hasShareablePR ? `<button class="recap-share-btn tactile-scale" data-action="share-pr-card">${icon('trophy', { size: 18 })} Share your PR</button>` : ''}
      <button class="recap-share-btn tactile-scale" data-action="share-workout-card">${icon('share', { size: 18 })} Share workout</button>
    </div>` : ''}`;
  const tabBar = `
    <div class="an-tabbar recap-tabbar">
      <button class="an-tab ${tab === 'summary' ? 'an-tab--active' : ''}" data-recap-tab="summary" aria-pressed="${tab === 'summary'}">Summary</button>
      <button class="an-tab ${tab === 'breakdown' ? 'an-tab--active' : ''}" data-recap-tab="breakdown" aria-pressed="${tab === 'breakdown'}">Breakdown</button>
    </div>`;

  let body;
  if (tab === 'breakdown') {
    body = `
      ${r.lifts.length ? `<div class="recap-section-title">Every set</div>${_liftSetGrid(r)}` : ''}${r.types.includes('gym') ? `${_sessionTotals(r)}${_recapVolumeExplanationHTML(r)}${options.studio && r.gymRpe ? `<div class="recap-stats">${statTile('Gym RPE', esc(`${r.gymRpe}/10`))}</div>` : ''}` : ''}
      ${r.muscles && r.muscles.length ? `<div class="recap-section-title">Muscle focus · weighted sets</div>${_muscleBar(r)}` : ''}
      ${r.run ? `<div class="recap-section-title">Run detail</div>${_runTilesFull(r)}${_hrZoneBar(r)}${_splitTableFull(r, thresholdSec)}${_gpsQualityAudit(r)}` : ''}
    `;
  } else if (options.studio) {
    body = _studioSummary(r, insights, thresholdSec, options);
  } else {
    // Imported/manual runs have distance but no GPS route in IndexedDB. An empty
    // map container read as a broken screen; say so explicitly instead.
    const runHasRoute = !!(r.run && (r.run.splits?.length || r.run.gpsQuality));
    const mapHTML = r.muscleMap?.hasData
      ? muscleHeatmapHTML(r.muscleMap, { label: 'Muscles worked', caption: "Share of this session's work" })
      : '';
    // History folds the map under LIFTS; the Studio finish does the same.
    const mapFold = mapHTML && options.mapCollapsed
      ? `<details class="recap-map-fold"><summary>Muscle map<span>${esc((r.muscleMap.top || []).slice(0, 3).map((muscle) => muscle.label).join(', '))}</span></summary>${mapHTML}</details>`
      : '';
    body = `
      ${_comparisonLine(r)}
      <div class="recap-stats">${_summaryTiles(r)}</div>
      ${_recapGarminHTML(r)}
      ${options.mapCollapsed ? '' : mapHTML}
      ${r.run && r.run.distKm > 0
        ? (runHasRoute
          ? `<div id="recapMapContainer" class="recap-map"></div>`
          : `<div class="recap-no-route">No GPS route recorded for this run.</div>`)
        : ''}
      ${r.notes ? `<div class="recap-note"><span class="recap-note__label">Workout note</span><span class="recap-note__text">${esc(r.notes)}</span></div>` : ''}
      ${insights.length ? `<div class="recap-section-title">Insights</div>
        <ul class="recap-insights">${insights.map((i) =>
          `<li class="recap-insight--${esc(i.priority || 'info')}">${esc(i.text)}</li>`).join('')}</ul>` : ''}
      ${r.lifts.length ? `<div class="recap-section-title">Lifts</div>${_liftSummaryRows(r)}` : ''}
      ${_recapVolumeExplanationHTML(r)}
      ${mapFold}
      ${r.run && r.run.splits.length ? `<div class="recap-section-title">Pace / km</div>${_paceChart(r, thresholdSec)}` : ''}
    `;
  }
  const studioShare = options.studio && showShareRow ? `<div class="studio-recap-share">${hasShareablePR ? '<button data-action="share-pr-card">Share PR</button>' : ''}<button data-action="share-workout-card">Share workout</button></div>` : '';
  return `${head}${tabBar}<div class="recap-tabbody">${body}</div>${studioShare}`;
}

// Paint the current recap tab into the panel, wire the Summary|Breakdown tabs,
// and (Summary only) mount the GPS map. Re-run on every tab switch.
function _paintRecap() {
  const state = _getState?.();
  if (!state) return null;
  const { week, day, sessionId, finished } = _recapCtx;
  const recap = buildSessionRecap(state, week, day, sessionId, sessionId ? 'run' : 'all');
  let insights = [];
  try { insights = insightsForSession(state, recap.types); } catch (_) { insights = []; }

  const content = document.getElementById('sessionRecapContent');
  if (!content) return recap;
  const schedule = finished && recap.dateISO === todayKey()
    ? buildHomeWeekStrip({ state, program: resolveProgramForState(state, state.activeProgramId), today: todayKey() }) : null;
  content.innerHTML = renderSessionRecapHTML(recap, insights, state.thresholdPaceSeconds || null, _recapTab, { studio: true, finished, schedule });
  content.querySelectorAll('[data-recap-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      _recapTab = btn.getAttribute('data-recap-tab'); _paintRecap();
      content.querySelector(`[data-recap-tab="${_recapTab}"]`)?.focus({ preventScroll: true });
    });
  });

  // The map lives on the Summary tab (async — loads coords + Leaflet).
  if (_recapTab === 'summary' && recap.run && recap.run.distKm > 0 && content.querySelector('#recapMapContainer')) {
    try {
      renderRunMap(week, day, recap.run.distKm, {
        containerId: 'recapMapContainer', splits: recap.run.splits, thresholdSec: state.thresholdPaceSeconds,
        activationId: state.activeActivationId,
        sessionId: recap.run.sessionId,
        state,
      });
    } catch (_) { /* map is best-effort */ }
  }
  return recap;
}

export function recapHistoryDestination() {
  const state = _getState?.();
  const { week, day, sessionId } = _recapCtx;
  const recap = buildSessionRecap(state, week, day, sessionId, sessionId ? 'run' : 'all');
  if (recap.types.length !== 1 || recap.run?.sessionCount > 1) return { date: recap.dateISO, directIfSingle: true };
  const kind = recap.types[0] === 'gym' ? 'strength' : 'run';
  return { date: recap.dateISO, exact: { week: String(week), day, kind, sessionId: sessionId || recap.run?.sessionId || null } };
}

let _recapNavigation;

export function openSessionRecap(week, day, sessionId = null, { finished = false } = {}) {
  const state = _getState?.();
  if (!state) return;
  _recapCtx = { week, day, sessionId, finished };
  _recapTab = 'summary';
  const screen = document.getElementById('sessionRecapScreen');
  if (screen && !isSessionRecapOpen()) {
    const restore = captureReturn(document.querySelector('.view-container.active'));
    _recapNavigation = pushNavigation({ back: () => {
      closeSessionRecap();
      restore();
    } });
  }
  if (screen) screen.style.display = 'flex';
  const recap = _paintRecap();
  const scroll = document.getElementById('sessionRecapScroll');
  if (scroll) scroll.scrollTop = 0;

  // Celebrate the actual achievement once, without covering the receipt.
  if (finished && recap && recap.lifts?.some(l => l.pr)) {
    try { hapticSuccess(); } catch (_) { /* best-effort */ }
  }
}

export function closeSessionRecap() {
  const screen = document.getElementById('sessionRecapScreen');
  if (screen) screen.style.display = 'none';
  retireNavigation(_recapNavigation);
  _recapNavigation = null;
}

export function isSessionRecapOpen() {
  const screen = document.getElementById('sessionRecapScreen');
  return !!screen && screen.style.display !== 'none';
}

if (typeof document !== 'undefined') {
  document.addEventListener('app:garmin-synced', () => {
    if (isSessionRecapOpen()) {
      try { _paintRecap(); } catch (_) { /* keep last rendered recap */ }
    }
  });
}
