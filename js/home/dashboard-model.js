// @ts-check
// =============================================================================
// DASHBOARD MODEL — the unified "brain pass" for the At a Glance dashboard.
//
// Computed ONCE per Home render and handed to every tile, so:
//   • every tile reads the SAME numbers (no divergent per-tile recompute),
//   • tiles become pure presenters (hero + delta + sparkline + insight),
//   • the intelligence lives in one testable, side-effect-free place.
//
// Pure function of (state, days, program, selectedDay). No DOM, no getState,
// no engine singletons — so it is unit-testable and cheap to call.
// =============================================================================
import { formatPaceClock } from '../workout/run-units.js';
import {
  strengthLoadSeries, enduranceLoadSeries, recoveryCostSeries, weeklyLoadMetricsSeries,
  recoveryCostBalance,
} from '../brain/load_models.js';
import { workoutQuality } from '../metrics/metrics-strength.js';
import { trainingStatus } from '../brain/briefing.js';
import { generateRecommendation } from '../brain/recommendations.js';
import { resolveDayDisposition } from '../brain/day-verdict.js';
import { resolveEffectiveDay } from '../coaching/effective-day.js';
import { assessOvertrainingRisk } from '../brain/risk.js';
import { buildReadinessSnapshot } from '../analytics/readiness.js';
import { getFastingContext } from '../fasting.js';
import { isCompletedSet as isDone, dayVolume, setCompletedReps } from '../set-utils.js';
import { loggedDateSet, hasAnyStoredTraining } from '../analytics/logged-days.js';
import { buildCalendarWeekStrength, indexSlotsByDate } from '../analytics/weekly-aggregate.js';
import { addDaysISO, daysBetween, localDayKey, todayKey } from '../dates.js';
import { runDaySummary, runSessionsForDay } from '../state/run-sessions.js';
import { estimatedE1rmForSet } from '../strength/e1rm.js';
import { canonicalExerciseId } from '../exercises/catalog.js';
import { normalizeUi } from '../ui/customize.js';
import { createRestDayLookup } from '../metrics/streak-calendar.js';
import { evaluateSessionCompletion } from '../workout/completion-policy.js';
import { canonicalRecordView } from '../workout/canonical-set-view.js';
import { activeActivation, activationPlanStartDate, programWeekStartISO } from '../programs/plan-dates.js';

const TONE_COLOR = {
  positive: 'var(--color-green)',
  progress: 'var(--color-green)',
  neutral:  'var(--color-blue)',
  caution:  'var(--color-amber)',
  warning:  'var(--color-red)',
};

const num = (v) => parseFloat(v) || 0;

// Last `n` non-undefined values of a series (for sparklines).
function tail(arr, n) {
  if (!Array.isArray(arr)) return [];
  return arr.slice(Math.max(0, arr.length - n));
}

// Week-over-week delta descriptor. `higherIsBetter` flips the good/bad colour.
function makeDelta(current, prev, { higherIsBetter = true, unit = '', pct = true } = {}) {
  if (!prev || prev === 0) return null;
  const diff = current - prev;
  if (diff === 0) return { dir: 'flat', good: true, label: `0${unit}`, pctLabel: '0%' };
  const dir = diff > 0 ? 'up' : 'down';
  const good = higherIsBetter ? diff > 0 : diff < 0;
  const pctVal = Math.round((diff / prev) * 100);
  return {
    dir, good,
    label: `${diff > 0 ? '+' : ''}${unit === 'kg' ? Math.round(diff) : Math.round(diff * 10) / 10}${unit}`,
    pctLabel: `${Math.abs(pctVal)}%`,
    usePct: pct,
  };
}

// ---------------------------------------------------------------------------
// MAIN
// ---------------------------------------------------------------------------
export function computeDashboardModel(state, days, program, selectedDay, opts = {}) {
  const weeks = state?.weeks || {};
  const wkNum = parseInt(state?.currentWeek, 10) || 1;
  const wk = String(wkNum);
  const weekKeys = Object.keys(weeks).map(Number).filter(n => !isNaN(n));
  const maxWeek = weekKeys.length ? Math.max(...weekKeys) : wkNum;

  // ---- Load series (pure) -------------------------------------------------
  const volumeSeries   = strengthLoadSeries(state, days, maxWeek);
  const distanceSeries = enduranceLoadSeries(state, days, maxWeek);
  const costSeries     = recoveryCostSeries(state, days, maxWeek);
  const { atl: atlSeries, ctl: ctlSeries } = weeklyLoadMetricsSeries(state, days, maxWeek);
  const balance        = recoveryCostBalance(state, days, wk, maxWeek);

  const idx = wkNum - 1;
  const volCurrent  = volumeSeries[idx]   || 0;
  const distCurrent = distanceSeries[idx]   || 0;

  // Fair week-over-week: an in-progress week must be judged against the SAME
  // weekdays last week, not last week's finished total. Otherwise day one of a
  // new week always reads as a volume/distance drop (partial vs full). We sum the
  // previous week only over the days already trained/run this week — a
  // "same point in the week" pace comparison. Falls through to a full-week vs
  // full-week compare naturally once every trained day has been logged.
  const curWkData  = weeks[wk];
  const prevWkData = weeks[String(wkNum - 1)];
  const paceMatchedPrev = (valueFn) => {
    if (!prevWkData) return 0;
    return days.reduce((sum, d) => (valueFn(curWkData, d) > 0 ? sum + valueFn(prevWkData, d) : sum), 0);
  };
  const liftVolOf = (wd, d) => dayVolume(wd?.lifts?.[d]);
  const runDistOf = (wd, d) => parseFloat(runDaySummary(wd, d).dist) || 0;
  const volPrev  = paceMatchedPrev(liftVolOf);
  const distPrev = paceMatchedPrev(runDistOf);

  // ---- Readiness (multi-signal, Garmin-style) ----------------------------
  // ONE owner (analytics/readiness.js): Home, Progress and the Recovery screen
  // read the same score, confidence and limiting signal, including the dated
  // load-baseline evidence gate.
  const today = localDayKey(opts.todayISO || opts.today) || todayKey();
  const slotIndex = indexSlotsByDate(state, { tz: opts.tz });
  const readinessSnapshot = buildReadinessSnapshot(state, { todayISO: today, index: slotIndex, tz: opts.tz });
  const { ready, readyNoLoad, baseline } = readinessSnapshot;
  const hc = state?.healthConnect || {};
  const sleepHours = readinessSnapshot.signals.sleepHours;

  // ---- EWMA load / freshness ---------------------------------------------
  const lm = state?.loadMetrics || {};
  const atl = num(lm.atl);
  const ctl = num(lm.ctl);
  const rawHasLoad = ctl > 0;
  // Only interpret ATL/CTL once the dated baseline evidence is sufficient.
  const hasLoad = rawHasLoad && baseline?.sufficient === true;
  const tsb = hasLoad ? ctl - atl : 0;
  const acwr = hasLoad ? Math.round((atl / ctl) * 100) / 100 : 0;
  const ts = trainingStatus({ hasData: hasLoad, acwr });

  // ---- Prescriptive recommendation (reused coach brain) ------------------
  // When a real calendar-day EffectiveDay is supplied (Home, notifications,
  // cockpit, reports), the shared disposition owns the daily decision. Legacy
  // direct callers keep the established recommendation object unchanged.
  const effectiveDay = opts.effectiveDay || (opts.dateISO
    ? resolveEffectiveDay({ state, program, dateISO: opts.dateISO, todayISO: opts.todayISO || opts.today || today, days })
    : null);
  const decisionModel = {
    baseline,
    load: { atl, ctl, tsb, acwr, status: ts.status, tone: ts.tone, hasData: hasLoad, rawHasLoad, baseline },
    ready,
    readyNoLoad,
  };
  let risk = opts.risk || null;
  let disposition = null;
  let rec;
  if (effectiveDay) {
    if (!risk) {
      try { risk = assessOvertrainingRisk(decisionModel, state, days, { todayISO: effectiveDay.todayISO || opts.todayISO || today, program }); }
      catch { risk = null; }
    }
    try {
      disposition = resolveDayDisposition({
        state, program, model: { ...decisionModel, risk }, effectiveDay, risk,
        todayISO: effectiveDay.todayISO || opts.todayISO || today, days,
      });
      rec = {
        severity: disposition.severity,
        badge: disposition.badge,
        headline: disposition.headline,
        advice: disposition.advice,
        sessionLabel: disposition.session?.label || (disposition.mode === 'rest' ? 'Rest Day' : 'Session'),
        acwr,
        status: disposition.status,
        disposition,
        mode: disposition.mode,
        adviceClass: disposition.adviceClass,
        progressionPolicy: disposition.progressionPolicy,
        confidence: disposition.confidence,
        reasons: disposition.reasons,
      };
    } catch {
      rec = generateRecommendation(state, days, program, selectedDay, { todayISO: today, effectiveDay });
    }
  } else {
    try { rec = generateRecommendation(state, days, program, selectedDay, { todayISO: today }); }
    catch { rec = { severity: 'neutral', badge: 'Building', headline: '', advice: '', sessionLabel: '', acwr: 0, status: 'Building' }; }
  }

  // ---- This-week roll-up --------------------------------------------------
  // Two consistency views are tracked:
  //   • whole-week (consistencyTotal/Done/Pct)   — every planned slot this week.
  //   • scheduled-to-date (…ToDate)              — only the days that have already
  //     arrived (weekday ≤ today) OR already carry completed work.
  // The Hybrid Score judges adherence on the TO-DATE view, so an early week is
  // never scored as if Tue–Sun were already due and missed (the reported "27% of
  // the week done on Monday, marked down for today's workout" bug). Whole-week
  // stays for progress tiles that legitimately show how much of the week remains.
  const weekData = weeks[wk] || {};
  const asOfKey = opts.today || today;
  const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const startDay = state?.settings?.weekStartDay || 'mon';
  const startIdx = Math.max(0, ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(startDay));
  const weekOrder = [...['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].slice(startIdx),
                     ...['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].slice(0, startIdx)];
  const asOfDow = DOW[new Date(asOfKey + 'T00:00:00Z').getUTCDay()];
  const asOfIdx = weekOrder.indexOf(asOfDow);
  // A day is "overdue" only once it is STRICTLY in the past this week. TODAY's
  // own session is pending, not missed, until it is done (dayHasWork picks it up
  // the moment it is logged), so Monday morning never reads as a miss.
  const dayElapsed = (d) => { const i = weekOrder.indexOf(d); return asOfIdx === -1 || i === -1 ? false : i < asOfIdx; };
  const dayHasWork = (d) => {
    if (num(runDaySummary(weekData, d).dist) > 0) return true;
    const dl = weekData.lifts?.[d] || {};
    for (const lift in dl) if (Array.isArray(dl[lift]) && dl[lift].some(isDone)) return true;
    return false;
  };
  let sets = 0, reps = 0, consistencyDone = 0, consistencyTotal = 0;
  let consistencyDoneToDate = 0, consistencyTotalToDate = 0;
  let planTotal = 0, planDone = 0;
  const planStartDate = activationPlanStartDate(state);
  const activeWeekNum = Math.max(1, parseInt(String(wk || state.currentWeek || '1'), 10) || 1);
  const programAnchor = programWeekStartISO(state, activeWeekNum, activeActivation(state));
  days.forEach(d => {
    const due = dayElapsed(d) || dayHasWork(d);
    const bp = program?.days?.[d];
    const runScheduled = bp?.runs && !bp.runs.toLowerCase().includes('no structured') && bp.runs.toLowerCase() !== 'rest';
    const liftScheduled = Array.isArray(bp?.lifts) && bp.lifts.length > 0;
    const dayIndex = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(d);
    const dayDate = weekData.dates?.[d] || (programAnchor && dayIndex >= 0 ? addDaysISO(programAnchor, dayIndex) : null);
    const beforePlanStart = !!(planStartDate && dayDate && dayDate < planStartDate);
    if ((runScheduled || liftScheduled) && !beforePlanStart) {
      planTotal += 1;
      // Same modality-aware rule as the week rail (plan-progress.js): a run on a
      // lifting day is activity, not the planned session. This flag also decides
      // whether the coach's "log a few sessions" prompt is suppressed.
      if (evaluateSessionCompletion(state, program, wk, d).requiredLogged) planDone += 1;
    }
    if (runScheduled) {
      consistencyTotal++; if (due) consistencyTotalToDate++;
      if (num(runDaySummary(weekData, d).dist) > 0) { consistencyDone++; if (due) consistencyDoneToDate++; }
    }
    const dayLifts = weekData.lifts?.[d] || {};
    for (const lift in dayLifts) {
      if (!Array.isArray(dayLifts[lift])) continue;
      dayLifts[lift].forEach(s => {
        consistencyTotal++; if (due) consistencyTotalToDate++;
        if (isDone(s)) { consistencyDone++; if (due) consistencyDoneToDate++; sets++; reps += setCompletedReps(s); }
      });
    }
  });

  // ---- Canonical CALENDAR-week strength (the honest "this week") ----------
  // The At-a-Glance Weekly Volume tile reads THIS, not `week.*` above. `week.*`
  // tracks PROGRAM-week progression (consumed by the Hybrid Score / weekly
  // review); it can point at a frozen program week whose dates are last calendar
  // week — exactly the stale-attribution bug. The calendar aggregate buckets by
  // real stamped date, so an empty current calendar week reads as a true zero
  // and matches the In Focus graph + strength detail (all share this source).
  const calToday = opts.today || localDayKey(new Date(), opts.tz);
  const calCur = buildCalendarWeekStrength(state, { today: calToday, tz: opts.tz, index: slotIndex });
  const calPrev = buildCalendarWeekStrength(state, {
    weekStart: addDaysISO(calCur.weekKey, -7), today: calToday, tz: opts.tz, index: slotIndex,
  });
  // Pace-matched previous week: same elapsed weekday positions as this week, so a
  // partial week is never judged against a full one (mirrors the In Focus graph).
  const calElapsedN = calCur.days.filter(d => d.date <= calToday).length || 7;
  const calPrevPaceVol = calPrev.days.slice(0, calElapsedN).reduce((s, d) => s + d.volumeKg, 0);
  const calendarWeek = {
    weekKey: calCur.weekKey,
    startDate: calCur.startDate,
    endDate: calCur.endDate,
    sets: calCur.totalWorkingSets,
    reps: calCur.totalReps,
    volume: {
      current: calCur.totalVolumeKg,
      prev: calPrevPaceVol,
      delta: makeDelta(calCur.elapsedVolumeKg, calPrevPaceVol, { unit: 'kg' }),
    },
    sourceWeekNums: calCur.sourceWeekNums,
  };

  // ---- Body weight --------------------------------------------------------
  const bwLog = [...(state?.bodyWeightLog || [])].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  let bodyweight = { hasData: false, latest: null, delta7: null, trend: [] };
  if (bwLog.length) {
    const latest = bwLog[bwLog.length - 1];
    const targetDate = new Date(latest.date); targetDate.setDate(targetDate.getDate() - 7);
    let old = [...bwLog].reverse().find(e => new Date(e.date) <= targetDate);
    if (!old && bwLog.length > 1) old = bwLog[0];
    bodyweight = {
      hasData: true,
      latest: latest.weight,
      delta7: old && old.date !== latest.date ? Math.round((latest.weight - old.weight) * 10) / 10 : null,
      trend: tail(bwLog.map(e => e.weight), 10),
    };
  }

  // ---- Estimated big-3 1RM (inline, keeps model pure) --------------------
  const big3 = computeBig3(state);

  // ---- Pace (last logged runs across history, current program) -----------
  const pace = computePace(weeks, days, state?.settings?.distanceUnit || 'km');

  // ---- Streak -------------------------------------------------------------
  // One dated training-day set drives the streak, the freezes and "has this
  // athlete ever trained?" - so the first-run state costs no extra scan.
  const trainingDates = activeTrainingDates(weeks, days, state);
  const hasAnyTraining = trainingDates.size > 0 || hasAnyStoredTraining(state);
  let firstTrainingDate = null;
  for (const ds of trainingDates) {
    if (!firstTrainingDate || ds < firstTrainingDate) firstTrainingDate = ds;
  }
  const streak = computeStreak(weeks, days, state, today, trainingDates);

  // ---- Fasting ------------------------------------------------------------
  const fasting = getFastingContext(state || {});

  // ---- This-week vs last-week roll-up (for the home compare card) ---------
  const weekCompare = computeWeekCompare(weeks, days, wkNum);

  // ---- Goal progress ------------------------------------------------------
  const totalWeeks = program?.totalWeeks || 12;
  const calPct = Math.round((wkNum / totalWeeks) * 100);

  // ---- Health snapshot ----------------------------------------------------
  const health = {
    connected: !!hc.connected,
    sleepHours,
    restingHR: latestVal(hc.restingHR, 'bpm'),
    steps:     latestVal(hc.steps, 'count'),
    hrv:       latestVal(hc.hrv, 'rmssd'),
  };

  const model = {
    wkNum, maxWeek, hasLoad, baseline,
    load: { atl, ctl, tsb, acwr, status: ts.status, tone: ts.tone, color: TONE_COLOR[ts.tone] || TONE_COLOR.neutral, hasData: hasLoad, rawHasLoad, baseline },
    ready,
    readyNoLoad,
    rec,
    disposition,
    effectiveDay,
    risk,
    balance,
    series: {
      volume:   tail(volumeSeries, 8),
      distance: tail(distanceSeries, 8),
      cost:     tail(costSeries, 8),
      ctl:      tail(ctlSeries, 8),
      atl:      tail(atlSeries, 8),
    },
    week: {
      volume:   { current: volCurrent, prev: volPrev, delta: makeDelta(volCurrent, volPrev, { unit: 'kg' }), spark: tail(volumeSeries, 8) },
      distance: { current: distCurrent, prev: distPrev, delta: makeDelta(distCurrent, distPrev), spark: tail(distanceSeries, 8) },
      sets, reps, consistencyDone, consistencyTotal,
      consistencyPct: consistencyTotal > 0 ? Math.round((consistencyDone / consistencyTotal) * 100) : 0,
      // Session-plan progress uses the same modality-aware rule as the week
      // rail (requiredLogged), never a set-row percentage (H-F1).
      planDone,
      planTotal,
      planPct: planTotal > 0 ? Math.round((planDone / planTotal) * 100) : null,
      // Scheduled-to-date adherence (only days that have arrived / been trained).
      // Null when nothing is due yet, so the score's Consistency pillar can tell
      // "nothing scheduled yet" apart from "0% of what was due got done".
      consistencyDoneToDate, consistencyTotalToDate,
      consistencyPctToDate: consistencyTotalToDate > 0 ? Math.round((consistencyDoneToDate / consistencyTotalToDate) * 100) : null,
      // E5 — true-adherence quality of completed sets vs their prescribed target
      // (null until sets carry targets; the Consistency pillar folds it in gently).
      ...(() => { const q = workoutQuality(state, days, maxWeek); return { qualityPct: q.pct, qualityN: q.n }; })(),
    },
    calendarWeek,
    bodyweight,
    hasAnyTraining,
    firstTrainingDate,
    big3,
    pace,
    streak,
    fasting,
    goal: { calPct, wk: wkNum, total: totalWeeks, avgConsistency: avgConsistency(weeks, days, program, wkNum) },
    weekCompare,
    health,
  };

  model.topInsight = pickTopInsight(model);
  return model;
}

/**
 * A true first run is the only time Home hides its data cards: no training in
 * any week, no weigh-in, and no saved Home customization to respect. One honest
 * "start here" beats four cards of dashes for a brand-new athlete.
 *
 * @param {any} model
 * @param {any} state
 */
export function showHomeFirstRun(model, state) {
  if (!model) return false;
  if (model.hasAnyTraining) return false;
  if (model.bodyweight?.hasData) return false;
  const ui = normalizeUi(state?.settings?.ui);
  return ui.home.hidden.length === 0;
}

// ---------------------------------------------------------------------------
// The single most important thing to surface right now. Priority-ordered.
// Rendered as the one coach line inside Home's Today surface
// (renderHomeInsight in js/home.js), so it always describes the settled day. It
// also remains the intended copy source for the morning notification (R3).
// ---------------------------------------------------------------------------
export function pickTopInsight(m) {
  // ONE OWNER PER METRIC. The coach line is advisory: it must never restate a
  // figure another Home card already shows (HM7/HY6).
  //   • readiness      → the Today card's guidance (and the recovery detail)
  //   • weight/delta   → the bodyweight card
  //   • weekly volume  → the Strength week card's delta chip
  //   • planned/sets   → the week rail and the Strength card
  // What remains is genuinely advisory: safety/load, fasting, streak.
  const sessionDone = m.rec?.badge === 'Session Done';
  if (m.fasting.active) {
    return { text: `Fasting ${Math.floor(m.fasting.hours)}h — ${m.fasting.zone.name}`, tone: 'caution', nav: 'custom:fasting' };
  }
  if (m.load.hasData && m.load.acwr >= 1.5) {
    return { text: `Load spiking (ACWR ${m.load.acwr}). Ease off and protect recovery today.`, tone: 'warning', nav: 'training-status' };
  }
  if (m.load.hasData && m.load.acwr >= 1.3) {
    return { text: `Building load (ACWR ${m.load.acwr}) — hold volume, watch fatigue.`, tone: 'caution', nav: 'training-status' };
  }
  if (m.streak.current >= 3) {
    return { text: `${m.streak.current}-day training streak — keep it alive.`, tone: 'positive', nav: 'streak' };
  }
  if (sessionDone) {
    return { text: 'Session logged — recovery is the next rep.', tone: 'neutral', nav: 'progress' };
  }
  // Nothing worth a "because" line. With data but no story the card's advisory
  // line is removed entirely rather than printing a platitude in prime Home
  // space; the ask-the-coach chips keep the card useful on those days. An
  // empty profile still gets one honest prompt.
  const hasData = !!(m.ready?.hasData || (m.calendarWeek?.sets || 0) > 0 || (m.week?.planDone || 0) > 0);
  return hasData
    ? null
    : { text: 'Log a few sessions to unlock personalised insights.', tone: 'neutral', nav: 'progress' };
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------
function latestVal(log, key) {
  if (!Array.isArray(log) || !log.length) return null;
  const sorted = [...log].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  return sorted[0]?.[key] ?? null;
}

function computeBig3(state) {
  let sq = 0, bp = 0, dl = 0;
  const weeks = state?.weeks || {};
  for (const w in weeks) {
    const lifts = weeks[w]?.lifts || {};
    for (const day in lifts) {
      for (const lift in lifts[day]) {
        if (!Array.isArray(lifts[day][lift])) continue;
        const exerciseId = canonicalExerciseId(lift);
        lifts[day][lift].forEach(s => {
          if (!isDone(s) || s.type === 'W' || s.isWarmup) return;
          const view = canonicalRecordView(s);
          const w0 = num(view.w), r0 = parseInt(view.r, 10) || 0;
          if (w0 <= 0 || r0 <= 0) return;
          const e = estimatedE1rmForSet(lift, s);
          if (exerciseId === 'back_squat') { if (e > sq) sq = e; }
          else if (exerciseId === 'barbell_bench_press') { if (e > bp) bp = e; }
          else if (exerciseId === 'conventional_deadlift') { if (e > dl) dl = e; }
        });
      }
    }
  }
  return { sq: Math.round(sq), bp: Math.round(bp), dl: Math.round(dl), total: Math.round(sq + bp + dl) };
}

function parseMins(t) {
  if (!t) return 0;
  const p = String(t).split(':').map(Number);
  if (p.length === 3) return p[0] * 60 + p[1] + p[2] / 60;
  if (p.length === 2) return p[0] + p[1] / 60;
  return parseFloat(t) || 0;
}

// Average pace over the most recent runs (up to 6), distance-weighted.
function computePace(weeks, days, distUnit) {
  const runs = [];
  for (const w of Object.keys(weeks).map(Number).sort((a, b) => b - a)) {
    const wd = weeks[String(w)];
    days.forEach(d => {
      for (const r of runSessionsForDay(wd, d)) {
        if (num(r.dist) > 0 && parseMins(r.time) > 0) runs.push({ dist: num(r.dist), mins: parseMins(r.time) });
      }
    });
    if (runs.length >= 6) break;
  }
  const recent = runs.slice(0, 6);
  if (!recent.length) return { hasData: false, label: '--:--', unit: distUnit, spark: [] };
  let totalDist = 0, totalMins = 0;
  const spark = [];
  recent.forEach(r => {
    totalDist += r.dist; totalMins += r.mins;
    const dispDist = distUnit === 'mi' ? r.dist * 0.621371 : r.dist;
    spark.push(r.mins / dispDist);
  });
  const dispTotal = distUnit === 'mi' ? totalDist * 0.621371 : totalDist;
  const paceMin = totalMins / dispTotal;
  return { hasData: true, label: formatPaceClock(paceMin * 60), unit: distUnit, spark: spark.reverse() };
}

// The set of ISO dates on which real training was logged (gym or run). Shared
// by the streak view, the Hybrid Score history and the streak-freeze module so
// "what counts as a training day" has one definition (js/analytics/logged-days).
export function activeTrainingDates(weeks, days, state) {
  // `state` carries weeks; loggedDateSet reads state.weeks, so ensure it sees
  // the same weeks object even when a caller passes them separately.
  return loggedDateSet(state?.weeks === weeks ? state : { ...state, weeks }, days);
}

// A training streak counts SESSIONS, not calendar slips. Two rules make that
// honest:
//   • a planned rest day is NEUTRAL — it neither breaks nor extends the run, so
//     following the program can never cost a streak;
//   • TODAY is pending until it is logged, so the number runs through yesterday
//     instead of collapsing to 0 every morning (which also left the evening
//     streak alert and `streakRiskLine` unable to name the streak).
// The planned-rest predicate resolves the program that owned each date through
// the activation timeline (js/metrics/streak-calendar.js); unknown history is
// not rest, so missing data can never invent a longer streak.
const MAX_STREAK_LOOKBACK = 400;
const MAX_REST_GAP = 31;

function onlyRestDaysBetween(fromISO, toISO, isRestDay) {
  let cursor = addDaysISO(fromISO, 1);
  while (cursor && cursor < toISO) {
    if (!isRestDay(cursor)) return false;
    cursor = addDaysISO(cursor, 1);
  }
  return true;
}

export function computeStreak(weeks, days, state, todayISO = todayKey(), activeDates = null, options = {}) {
  // Copy: freeze dates are added below and a caller's set must never be
  // mutated by reading the streak (the old code added them in place).
  const active = new Set(activeDates || activeTrainingDates(weeks, days, state));
  // Streak freezes (R7): a frozen day counts for streak continuity, so an
  // occasional missed day doesn't wipe a long streak.
  (state?.streakFreezes?.used || []).forEach(ds => active.add(ds));

  const isRestDay = typeof options?.isRestDay === 'function'
    ? options.isRestDay
    : createRestDayLookup(state);

  let current = 0;
  let cursor = active.has(todayISO) ? todayISO : addDaysISO(todayISO, -1);
  for (let i = 0; i < MAX_STREAK_LOOKBACK && cursor; i++) {
    if (active.has(cursor)) current++;
    else if (!isRestDay(cursor)) break;
    cursor = addDaysISO(cursor, -1);
  }

  // The longest run allows planned rest days between sessions for the same
  // reason, and only those.
  const sorted = [...active].sort();
  let longest = 0, run = 0, prev = null;
  for (const ds of sorted) {
    if (!prev) {
      run = 1;
    } else {
      const gap = daysBetween(prev, ds);
      if (gap === 1) run++;
      else if (gap > 1 && gap <= MAX_REST_GAP && onlyRestDaysBetween(prev, ds, isRestDay)) run++;
      else run = 1;
    }
    if (run > longest) longest = run;
    prev = ds;
  }
  return { current, longest, total: active.size };
}

// This-week vs previous-week totals for the home compare card. Tonnage uses the
// canonical dayVolume (completed working sets, warm-ups excluded); distance is
// raw km (the view converts to the user's unit). Returns hasPrev:false when
// there is no previous week to compare against.
function computeWeekCompare(weeks, days, wkNum) {
  const prevWeek = wkNum - 1;
  if (prevWeek < 1) return { hasPrev: false };
  const prevWkData = weeks[String(prevWeek)];
  if (!prevWkData) return { hasPrev: false };
  const curWkData = weeks[String(wkNum)] || {};

  let prevVol = 0, prevDist = 0, curVol = 0, curDist = 0;
  days.forEach(d => {
    prevDist += num(runDaySummary(prevWkData, d).dist);
    curDist  += num(runDaySummary(curWkData, d).dist);
    prevVol  += dayVolume(prevWkData.lifts?.[d]);
    curVol   += dayVolume(curWkData.lifts?.[d]);
  });
  return {
    hasPrev: true,
    prevWeek,
    volume:   { current: curVol,  prev: prevVol },
    distance: { current: curDist, prev: prevDist },
  };
}

// Program-long adherence baseline over COMPLETED weeks only (w < wkNum). The
// in-progress current week is deliberately excluded: including it dragged the
// baseline down every Monday (a week that is 27% done because it just started
// is not evidence of poor adherence). The current week still lifts the score
// via the pillar's scheduled-to-date term; this stays the stable anchor.
function avgConsistency(weeks, days, program, wkNum) {
  let total = 0, n = 0;
  for (let w = 1; w < wkNum; w++) {
    const wd = weeks[String(w)];
    if (!wd) continue;
    let done = 0, tot = 0;
    days.forEach(d => {
      const bp = program?.days?.[d];
      const runScheduled = bp?.runs && !bp.runs.toLowerCase().includes('no structured') && bp.runs.toLowerCase() !== 'rest';
      if (runScheduled) { tot++; if (num(runDaySummary(wd, d).dist) > 0) done++; }
      const dl = wd.lifts?.[d] || {};
      for (const lift in dl) if (Array.isArray(dl[lift])) dl[lift].forEach(s => { tot++; if (isDone(s)) done++; });
    });
    if (tot > 0) { total += done / tot; n++; }
  }
  return n > 0 ? Math.round((total / n) * 100) : 0;
}
