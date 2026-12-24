// @ts-check
// Shared deterministic synthetic fixtures for Phase 4B coaching tests.
// Dates are relative to the test day so journeys stay deterministic whenever
// they run, while never reading or writing real athlete data.
import { addDaysISO, localDayKey, startOfProgramWeek, todayKey } from '../../js/dates.js';
import { resolveEffectiveDay } from '../../js/coaching/effective-day.js';
import { computeDashboardModel } from '../../js/home/dashboard-model.js';
import { buildTodayCardModel } from '../../js/home/today-card.js';
import { buildMorningBriefing, briefingToText } from '../../js/brain/morning-briefing.js';
import { answerCoachQuestion } from '../../js/brain/coach-qa.js';

export const DAYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function todayISO() {
  return todayKey();
}

export function weekdayKey(dateISO) {
  const key = localDayKey(dateISO);
  const [y, m, d] = key.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()];
}

export function dateForOffset(offset = 0, from = todayKey()) {
  return addDaysISO(from, offset);
}

export function weekStartFor(dateISO = todayKey()) {
  return startOfProgramWeek(dateISO);
}

export function restDay(title = 'Rest') {
  return { title, badge: 'Recovery', color: 'var(--text-muted)', desc: '', lifts: [], runs: 'Rest' };
}

export function planDay(title, lifts = ['Bench Press'], overrides = {}) {
  return {
    title,
    badge: 'Training',
    color: 'var(--accent-blue)',
    desc: lifts.map((lift) => `${lift} (3×8)`).join(', '),
    lifts,
    runs: 'Rest',
    ...overrides,
  };
}

export function fullWeekProgram({ days = {}, totalWeeks = 8, id = 'p4b', mods = null, overrides = {} } = {}) {
  const baseDays = {};
  for (const day of DAYS) baseDays[day] = restDay();
  Object.assign(baseDays, days);
  return {
    id,
    name: 'Phase 4B Synthetic Plan',
    totalWeeks,
    progressionStyle: 'double',
    days: baseDays,
    weeklyVolModifiers: mods || Object.fromEntries(
      Array.from({ length: totalWeeks }, (_, i) => [String(i + 1), { sets: 3, reps: '8', intensityLabel: 'Build' }]),
    ),
    ...overrides,
  };
}

export function makeState(program, {
  currentWeek = '1',
  today = todayKey(),
  weekDates = null,
  lifts = {},
  liftMeta = {},
  sessionStatus = {},
  weekSchedule = {},
  weekScheduleMeta = {},
  weekOverrides = null,
  loadMetrics = { atl: 0, ctl: 0 },
  settings = {},
  weeksExtra = {},
  ...extra
} = {}) {
  const weekKey = String(currentWeek);
  const start = weekStartFor(today);
  const dates = weekDates || Object.fromEntries(DAYS.map((day, index) => [day, addDaysISO(start, index)]));
  const week = {
    activationId: 'act_p4b',
    programId: program?.id || 'p4b',
    dates,
    lifts: { ...lifts },
    liftMeta: { ...liftMeta },
    sessionStatus: { ...sessionStatus },
    sessionSummary: {},
    runs: {},
    runSessions: {},
    gymStats: {},
    gymRpe: {},
    notes: {},
    bodyWeight: {},
  };
  const p = weekOverrides ? { ...program, weekOverrides } : program;
  return {
    state: {
      currentWeek: weekKey,
      weekStartedAt: start,
      activeProgramId: p?.id || 'p4b',
      activeActivationId: 'act_p4b',
      settings: {
        name: 'Sam Synthetic',
        weightUnit: 'kg',
        distanceUnit: 'km',
        progressionIncrement: 2.5,
        progressionStrategy: 'double',
        progressionGoal: 'strength',
        recoveryAwareProgression: true,
        modules: {},
        ...settings,
      },
      loadMetrics,
      healthConnect: {},
      wellnessLog: [],
      weeks: { [weekKey]: week, ...weeksExtra },
      weekSchedule,
      weekScheduleMeta,
      hybridScore: { history: [], xp: 0 },
      ...extra,
    },
    program: p,
  };
}

/** Resolve the surfaces the app actually consumes for one date. */
export function buildSurfaces({ state, program, dateISO = todayKey(), days = DAYS, risk = null }) {
  const effectiveDay = resolveEffectiveDay({ state, program, dateISO, todayISO: dateISO, days });
  const focus = effectiveDay.items?.find((item) => !['completed', 'skipped', 'moved_away'].includes(item.state))
    || effectiveDay.items?.find((item) => item.state === 'completed');
  const model = computeDashboardModel(state, days, program, focus?.day || weekdayKey(dateISO), {
    today: dateISO, todayISO: dateISO, effectiveDay, ...(risk ? { risk } : {}),
  });
  const now = new Date(`${dateISO}T09:00:00`);
  const card = buildTodayCardModel({
    state, program, model, now, todayDay: model.disposition?.session?.day || weekdayKey(dateISO),
    noSession: effectiveDay.restInfo?.movedAway?.length > 0 && !effectiveDay.restInfo?.hasActionableSession,
    effectiveDay, disposition: model.disposition,
  });
  const briefing = buildMorningBriefing({
    state, model, score: null, program, selectedDay: model.disposition?.session?.day || weekdayKey(dateISO),
    now, effectiveDay, disposition: model.disposition, days,
  });
  const qa = answerCoachQuestion('train-today', {
    model, risk: model.risk, session: {
      isRest: model.disposition?.mode === 'rest',
      done: model.disposition?.mode === 'done',
      label: model.disposition?.session?.label,
    },
    disposition: model.disposition, effectiveDay,
  });
  return {
    effectiveDay, model, disposition: model.disposition, rec: model.rec, card, briefing, qa,
    briefingText: briefingToText(briefing),
  };
}

export function completedSet(w = 60, r = 8, extra = {}) {
  return { c: true, w: String(w), r: String(r), tr: String(extra.tr ?? r), ...extra };
}

export function highReadinessState(state, today = todayKey()) {
  const yesterday = addDaysISO(today, -1);
  return {
    ...state,
    wellnessLog: [{ date: today, sleep: 8.5, mood: 5, energy: 5, motivation: 5, perceivedRecovery: 5, soreness: 1 }],
    healthConnect: {
      connected: true,
      sleep: [{ date: today, totalHours: 8.5 }],
      hrv: [{ date: today, rmssd: 72 }, { date: yesterday, rmssd: 66 }],
      restingHR: [{ date: today, bpm: 50 }, { date: yesterday, bpm: 52 }],
      steps: [], vo2max: [],
    },
  };
}

export function establishedLoadWeeks(today = todayKey()) {
  const dates = Array.from({ length: 8 }, (_, i) => addDaysISO(today, -28 + Math.round((28 * i) / 7)));
  const weeks = {};
  dates.forEach((date, i) => {
    weeks[`baseline_${i}`] = {
      activationId: 'old',
      programId: 'old',
      dates: { mon: date },
      lifts: { mon: { 'Back Squat': [completedSet(100, 5, { tr: 5 })] } },
      gymRpe: { mon: '7' },
      gymStats: { mon: { time: '45:00' } },
      runs: {},
      runSessions: {},
    };
  });
  return weeks;
}
