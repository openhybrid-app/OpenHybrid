// @ts-check
// =============================================================================
// TRAINING CONTEXT (js/portability/training-context.js)
//
// A compact, self-contained export for an external coach or AI: the athlete's
// stated goals/settings, their active plan, and recent training in a chosen
// date window. It is deliberately NOT a backup and NOT a full state dump.
//
// Version 2 adds explicit options (date range, compact/detailed output,
// inclusion groups) and convention/data-quality facts. Legacy v1 consumers can
// still read `format`, `generated`, `profile`, `body`, `activePlan` and
// `recent.trainingDays` — the compact shape of a completed set is unchanged.
//
// Never included by default: name, notes, exercise notes/links, GPS routes,
// photos, health records, body tape/body-fat, or any account identifier. There
// is no backend; the file leaves only when the athlete exports it.
// =============================================================================
import { addDaysISO, localDayKey, todayKey } from '../dates.js';
import { getWeekModifier } from '../schema.js';
import { liftTarget } from '../engine.js';
import { normalizeWeighIns } from '../metrics/bodyweight.js';
import { isValidWorkingSet, setConventionLabels, setSummary } from '../set-utils.js';
import { indexSlotsByDate, weekStartOf } from '../analytics/weekly-aggregate.js';
import { buildRecentWeekSeries } from '../analytics/progress-landing.js';
import { buildMuscleModel } from '../analytics/muscles.js';
import { validateCustomRange } from '../analytics/ranges.js';
import { parseDurationSeconds } from '../state/run-sessions.js';
import { moduleEnabled } from '../modules.js';
import { calculateSet, hasSetCalculation } from '../workout/set-calculator.js';
import { exerciseConfigKey } from '../workout/exercise-prefs.js';

export const TRAINING_CONTEXT_FORMAT = 'openhybrid-training-context';
export const TRAINING_CONTEXT_VERSION = 2;
export const CONTEXT_WEEKS = 8;
export const CONTEXT_MAX_SESSIONS = 24;
export const CONTEXT_MAX_RANGE_DAYS = 366;

/**
 * Selectable inclusion groups, in stable UI order. Notes are opt-in and the
 * only group that can carry free text.
 */
export const CONTEXT_INCLUDE_GROUPS = Object.freeze([
  Object.freeze({ id: 'goals', label: 'Goals and profile' }),
  Object.freeze({ id: 'activePlan', label: 'Active plan' }),
  Object.freeze({ id: 'equipment', label: 'Equipment and units' }),
  Object.freeze({ id: 'liftingHistory', label: 'Lifting history' }),
  Object.freeze({ id: 'effort', label: 'Effort (RIR/RPE/failure)' }),
  Object.freeze({ id: 'progression', label: 'Progression evidence' }),
  Object.freeze({ id: 'prs', label: 'Personal records' }),
  Object.freeze({ id: 'volume', label: 'Weekly volume' }),
  Object.freeze({ id: 'muscleDistribution', label: 'Muscle distribution' }),
  Object.freeze({ id: 'conditioning', label: 'Conditioning' }),
  Object.freeze({ id: 'conventions', label: 'Convention and calculation facts' }),
  Object.freeze({ id: 'workload', label: 'Data quality and uncertainty' }),
  Object.freeze({ id: 'notes', label: 'Training notes (opt-in, private)' }),
]);

/** @type {Readonly<Record<string, boolean>>} */
export const DEFAULT_CONTEXT_INCLUDE = Object.freeze(Object.fromEntries(
  CONTEXT_INCLUDE_GROUPS.map((group) => [group.id, group.id !== 'notes']),
));

export const CONTEXT_RANGE_PRESETS = Object.freeze([
  Object.freeze({ id: '4w', label: 'Last 4 weeks', weeks: 4 }),
  Object.freeze({ id: '8w', label: 'Last 8 weeks', weeks: 8 }),
  Object.freeze({ id: '12w', label: 'Last 12 weeks', weeks: 12 }),
  Object.freeze({ id: '26w', label: 'Last 26 weeks', weeks: 26 }),
  Object.freeze({ id: 'custom', label: 'Custom dates', weeks: null }),
]);

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

const round1 = (value) => Math.round(Number(value) * 10) / 10;
const numberOrNull = (value) => {
  if (value === '' || value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
const intOrNull = (value) => {
  const number = parseInt(String(value ?? ''), 10);
  return Number.isFinite(number) ? number : null;
};
const noteText = (value, max = 240) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

/**
 * Resolve external options into a deterministic, bounded descriptor.
 * @param {any} options
 */
export function normalizeContextOptions(options = {}) {
  /** @type {'compact'|'detailed'} */
  const detail = options.detail === 'detailed' ? 'detailed' : 'compact';
  const weeks = Math.max(1, Math.min(26, Math.round(Number(options.weeks ?? options.recentWeeks) || CONTEXT_WEEKS)));
  const surrounding = options.include && typeof options.include === 'object' ? options.include : {};
  /** @type {Record<string, boolean>} */
  const include = {};
  for (const group of CONTEXT_INCLUDE_GROUPS) {
    include[group.id] = typeof surrounding[group.id] === 'boolean'
      ? surrounding[group.id]
      : DEFAULT_CONTEXT_INCLUDE[group.id];
  }
  const maxSessions = Math.max(1, Math.min(80, Math.round(Number(options.maxSessions) || CONTEXT_MAX_SESSIONS)));
  const hasFrom = typeof options.fromISO === 'string' && options.fromISO !== '';
  const hasTo = typeof options.toISO === 'string' && options.toISO !== '';
  if (hasFrom || hasTo) {
    const checked = validateCustomRange(options.fromISO, options.toISO);
    if (!checked.ok) throw new Error('buildTrainingContext: invalid date range');
    if (checked.days > CONTEXT_MAX_RANGE_DAYS) {
      throw new Error(`Training context range is limited to ${CONTEXT_MAX_RANGE_DAYS} days`);
    }
    return {
      detail, include, maxSessions,
      range: { mode: 'custom', fromISO: checked.startISO, toISO: checked.endISO, days: checked.days, weeks: null },
    };
  }
  return { detail, include, maxSessions, range: { mode: 'weeks', weeks, days: weeks * 7 } };
}

/** Per-side recorded work, kept in both compact and detailed contexts so an
 *  independent-side set never exports as an empty top-level weight/reps row. */
function contextSideMap(set, includeEffort = true) {
  const source = set?.sides && typeof set.sides === 'object' ? set.sides : null;
  if (!source) return null;
  const sides = {};
  for (const sideKey of ['left', 'right']) {
    const side = source[sideKey];
    if (!side || typeof side !== 'object') continue;
    /** @type {Record<string, any>} */
    const entry = {
      weight: numberOrNull(side.w),
      reps: intOrNull(side.r),
      completed: side.c === true,
    };
    if (side.sec != null && Number(side.sec) > 0) entry.seconds = numberOrNull(side.sec);
    if (side.dist != null && Number(side.dist) > 0) entry.metres = numberOrNull(side.dist);
    if (includeEffort) {
      if (side.rir != null) entry.rir = numberOrNull(side.rir);
      else if (side.rpe != null) entry.rpe = numberOrNull(side.rpe);
      if (side.failure === true) entry.failure = true;
    }
    sides[sideKey] = entry;
  }
  return Object.keys(sides).length ? sides : null;
}

/**
 * One completed set, reduced to the fields a coach can actually use. A load's
 * identity travels with it so an assisted pull-up cannot be read as a barbell
 * lift; arbitrary row metadata and notes do not.
 * @param {any} set
 * @param {{ detail?: 'compact'|'detailed', effort?: boolean, notes?: boolean }} [opts]
 */
function contextSet(set, opts = {}) {
  const detail = opts.detail === 'detailed';
  const includeEffort = opts.effort !== false;
  const includeNotes = opts.notes === true;
  const valid = isValidWorkingSet(set);
  const calc = (hasSetCalculation(set) || valid) ? calculateSet(set) : null;
  const partial = calc?.partial === true;
  if (!valid && !partial) return null;
  /** @type {Record<string, any>} */
  const out = {
    weight: numberOrNull(set?.w),
    reps: intOrNull(set?.r),
  };
  if (set?.mode === 'time' || Number(set?.sec) > 0) out.seconds = numberOrNull(set?.sec);
  if (set?.mode === 'distance' || Number(set?.dist) > 0) out.metres = numberOrNull(set?.dist);
  if (set?.loadMode) out.loadMode = String(set.loadMode);
  if (set?.basis) out.basis = String(set.basis);
  if (set?.band) out.band = String(set.band);
  if (set?.bw === true) out.bodyweight = true;
  if (includeEffort) {
    if (set?.failure === true) out.failure = true;
    if (set?.rir != null) out.rir = numberOrNull(set.rir);
    else if (set?.rpe != null) out.rpe = numberOrNull(set.rpe);
  }
  if (partial) {
    out.partial = true;
    out.completedSides = calc?.completedSides ?? 0;
    if (includeEffort) {
      const sides = set?.sides && typeof set.sides === 'object' ? set.sides : {};
      const sideEffort = /** @type {Record<string, any>} */ ({});
      for (const sideKey of ['left', 'right']) {
        const side = sides[sideKey];
        if (!side || typeof side !== 'object') continue;
        /** @type {Record<string, any>} */
        const effort = { completed: side.c === true };
        if (side.rir != null) effort.rir = numberOrNull(side.rir);
        else if (side.rpe != null) effort.rpe = numberOrNull(side.rpe);
        if (side.failure === true) effort.failure = true;
        sideEffort[sideKey] = effort;
      }
      if (Object.keys(sideEffort).length) out.sideEffort = sideEffort;
    }
  }
  const sides = contextSideMap(set, includeEffort);
  if (sides) out.sides = sides;
  if (includeNotes) {
    const note = noteText(set?.note, 200);
    if (note) out.note = note;
  }
  if (detail) {
    if (calc) {
      out.shape = calc.shape;
      out.workingSets = calc.workingSets ?? (valid ? 1 : 0);
      out.volumeKg = round1(calc.volumeKg);
      out.externalVolumeKg = round1(calc.externalVolumeKg ?? calc.volumeKg);
      out.totalReps = calc.totalReps;
      if (calc.e1rm?.eligible) {
        out.estimated1rm = {
          value: round1(calc.e1rm.value),
          basis: 'Epley estimate from eligible weighted reps',
        };
      }
    }
    if (set?.assistKg != null && Number(set.assistKg) >= 0) out.assistKg = numberOrNull(set.assistKg);
    if (set?.tempo) out.tempo = String(set.tempo);
    const labels = setConventionLabels(set, 'kg');
    const frozen = hasSetCalculation(set);
    const recordedMode = frozen
      ? set.calc.loadMode
      : (set?.loadMode || (set?.bw === true ? 'bodyweight' : set?.band ? 'banded' : 'weighted'));
    out.convention = {
      source: frozen ? 'frozen-snapshot' : 'legacy-stored',
      loadMode: recordedMode,
      weightMeans: labels?.weightSuffix ? labels.weightSuffix.trim() : (recordedMode === 'assisted' ? 'assist amount' : 'entered kg'),
      repsBasis: labels?.repsSuffix ? labels.repsSuffix.replace(/^\//, 'per ') : (out.partial ? 'completed sides only' : 'total reps as stored'),
      ...(frozen ? {
        loadClass: set.calc.loadClass,
        laterality: set.calc.laterality,
        sideStructure: set.calc.sideStructure,
        implementsMovedPerRep: set.calc.implementsMovedPerRep,
        weightEntry: set.calc.weightEntry,
        repEntry: set.calc.repEntry,
        sideUnit: set.calc.sideUnit,
        sideLogging: set.calc.sideLogging,
        e1rmPolicy: set.calc.e1rmPolicy,
      } : {}),
      ...(set?.type === 'W' ? { setType: 'warmup' } : set?.type === 'D' ? { setType: 'drop' } : set?.type === 'F' ? { setType: 'amrap' } : {}),
    };
  }
  return out;
}

/**
 * One dated session, merging same-day slots into the single training day the
 * calendar reports. Strength exercises merge their sets; runs add their distance
 * and duration. Routes are never read.
 * @param {string} dateISO
 * @param {any[]} slots
 * @param {{ detail: 'compact'|'detailed', include: Record<string, boolean>, notes: boolean, state?: any }} opts
 */
function contextDay(dateISO, slots, opts) {
  /** @type {Map<string, any[]>} */
  const exercises = new Map();
  let runKm = 0;
  let runSeconds = 0;
  let runType = null;
  /** @type {string[]} */
  const sessionNotes = [];
  for (const slot of slots) {
    if (opts.include.liftingHistory !== false) {
      for (const [name, sets] of Object.entries(slot?.lifts || {})) {
        if (!Array.isArray(sets)) continue;
        const cleaned = sets
          .map((set) => contextSet(set, {
            detail: opts.detail,
            effort: opts.include.effort,
            notes: opts.notes,
          }))
          .filter(Boolean);
        if (cleaned.length) exercises.set(name, [...(exercises.get(name) || []), ...cleaned]);
      }
    }
    if (opts.include.conditioning !== false) {
      const run = slot?.run;
      if (run) {
        runKm += Number(run.dist) || 0;
        runSeconds += parseDurationSeconds(run.time) || 0;
        runType = runType === 'run' || run.type !== 'walk' ? 'run' : (runType || 'walk');
      }
    }
    if (opts.notes && opts.state?.weeks?.[slot?.weekKey]) {
      const sessionNote = noteText(opts.state.weeks[slot.weekKey].notes?.[slot.day], 300);
      if (sessionNote && !sessionNotes.includes(sessionNote)) sessionNotes.push(sessionNote);
    }
  }
  const hasConditioning = opts.include.conditioning !== false && runKm > 0;
  if (!exercises.size && !hasConditioning) return null;
  return {
    date: dateISO,
    ...(exercises.size
      ? { exercises: [...exercises.entries()].map(([name, sets]) => ({ name, sets })) }
      : {}),
    ...(hasConditioning
      ? { run: { type: runType || 'run', distanceKm: round1(runKm), ...(runSeconds > 0 ? { seconds: Math.round(runSeconds) } : {}) } }
      : {}),
    ...(sessionNotes.length ? { notes: sessionNotes } : {}),
  };
}

/** Current week, clamped to the plan's real range. */
function currentPlanWeek(state, program) {
  const total = Math.max(1, Number(program?.totalWeeks) || 12);
  return Math.min(total, Math.max(1, parseInt(String(state?.currentWeek ?? 1), 10) || 1));
}

/**
 * The active plan at the CURRENT program week, using the same `liftTarget` the
 * cockpit uses. No progression sidecars or history are copied.
 * @param {any} state
 * @param {any} program
 */
function contextPlan(state, program) {
  if (!program) return null;
  const week = currentPlanWeek(state, program);
  const modifier = getWeekModifier(program, week);
  const days = {};
  for (const day of DAYS) {
    const source = program.days?.[day];
    if (!source) continue;
    const lifts = (source.lifts || []).filter((name) => typeof name === 'string' && name.trim());
    if (!lifts.length) continue;
    days[day] = {
      title: String(source.title || 'Training'),
      lifts: lifts.map((name) => {
        const target = liftTarget(source.desc, name, modifier, {
          program, week, dayKey: day,
        });
        const structured = {};
        for (const key of ['mode', 'sec', 'dist', 'loadMode', 'bw', 'band', 'assistKg', 'basis', 'loadModel']) {
          if (target[key] !== undefined && target[key] !== null) structured[key] = target[key];
        }
        return {
          name,
          sets: target.sets,
          reps: target.reps,
          ...(target.weight != null ? { weight: target.weight } : {}),
          ...(target.restSec != null ? { restSec: target.restSec } : {}),
          ...(target.targetRirMin != null ? { targetRirMin: target.targetRirMin, targetRirMax: target.targetRirMax } : {}),
          ...structured,
        };
      }),
    };
  }
  return {
    id: String(program.id || ''),
    name: String(program.name || ''),
    week,
    totalWeeks: Math.max(1, Number(program.totalWeeks) || 12),
    ...(program.progressionStyle ? { progressionStyle: program.progressionStyle } : {}),
    days,
  };
}

/** Plain-language facts that make the numbers interpretable off-device. */
function conventionFacts() {
  return {
    units: 'Weights are stored and exported in kilograms; distances use kilometres or metres as labelled.',
    volume: 'Volume counts external load × completed reps (or completed side work when independent L/R sides are logged). Body mass is never added to tonnage.',
    loadEntries: 'Each tagged working set carries a frozen convention snapshot (loading class, implements per rep, weight meaning, reps per side/total, side structure, side logging). Legacy untagged sets use their historic stored basis (legacy "each" counts a pair twice). New preferences never rewrite old sets.',
    perSide: 'When both sides are logged together, a per-side convention multiplies the entered load/reps as recorded by its snapshot. Independent L/R sets count only the completed side\'s work; a set with one side finished is partial, not a full working set.',
    assistance: 'Assisted and bodyweight work records assistance or added load without adding body mass to tonnage. Banded work records band resistance separately.',
    effort: 'Unrated effort is distinct from RIR 0 (which means no reps left / failure). Recorded RIR is converted to RPE as 10 − RIR; failure is a separate flag.',
    estimates: 'Estimated 1RM values are Epley estimates from eligible weighted rep sets, not tested maxima, and are suppressed where the convention does not support comparison.',
    records: 'PR flags compare only within a compatible convention cohort; a first-ever lift or a different convention is never shown as a PR.',
    scope: 'Only dated sessions inside the selected window are included. Nothing here is a medical diagnosis or a guarantee of adaptation.',
  };
}

/** Workload/data-quality statement for external analysis. */
function workloadFacts() {
  return {
    measured: [
      'Completed strength sets come from logged set values; runs come from logged or imported distance/time summaries.',
      'Weekly volume and muscle distribution come from the canonical analytics owners for the selected window.',
    ],
    estimated: [
      'Estimated 1RM values are Epley estimates from eligible weighted sets, not tested maxima.',
    ],
    uncertainties: [
      'Sessions without recorded effort are unrated, not RIR 0.',
      'Body mass is excluded from external volume; bodyweight/assisted work may carry no tonnage.',
      'Perceived effort is subjective and may be absent or inconsistent.',
      'Records with legacy storage predate frozen convention snapshots and keep their historic meaning.',
    ],
  };
}

/**
 * Build the compact or detailed context object.
 *
 * @param {any} state
 * @param {{
 *   program?: any, todayISO?: string, recentWeeks?: number, weeks?: number,
 *   maxSessions?: number, detail?: 'compact'|'detailed',
 *   include?: Record<string, boolean>,
 *   fromISO?: string, toISO?: string,
 * }} [options]
 */
export function buildTrainingContext(state, options = {}) {
  const today = localDayKey(options.todayISO || todayKey());
  if (!today) throw new Error('buildTrainingContext: invalid todayISO');
  const normalized = normalizeContextOptions(options);
  const detail = normalized.detail;
  const include = normalized.include;
  const maxSessions = normalized.maxSessions;
  const range = normalized.range;

  const index = indexSlotsByDate(state);
  let windowStart;
  let windowEnd;
  let series;
  if (range.mode === 'custom') {
    windowStart = range.fromISO;
    windowEnd = range.toISO;
    const firstWeek = /** @type {string} */ (weekStartOf(windowStart));
    const lastWeek = /** @type {string} */ (weekStartOf(windowEnd));
    let seriesWeeks = 1;
    let cursor = firstWeek;
    while (cursor && cursor < lastWeek && seriesWeeks < 53) {
      const next = addDaysISO(cursor, 7);
      if (!next) break;
      cursor = next;
      seriesWeeks += 1;
    }
    series = buildRecentWeekSeries(state, lastWeek, seriesWeeks, index, {
      startISO: windowStart,
      endISO: windowEnd,
    });
  } else {
    const weeks = /** @type {number} */ (range.weeks);
    windowEnd = today;
    windowStart = addDaysISO(today, -(weeks * 7 - 1));
    series = buildRecentWeekSeries(state, weekStartOf(today), weeks, index);
  }

  const settings = state?.settings || {};
  const weighIns = normalizeWeighIns(state?.bodyWeightLog);
  const latestWeight = weighIns.length ? weighIns[weighIns.length - 1] : null;
  /** @type {string[]} */
  const dates = [];
  for (const [date] of index.allByDate) {
    if (date >= windowStart && date <= windowEnd) dates.push(date);
  }
  dates.sort((a, b) => b.localeCompare(a));
  /** @type {any[]} */
  const allDays = [];
  /** @type {Array<{date:string, exercise:string, set:any, calc:any}>} */
  const windowSets = [];
  /** @type {any[]} */
  const prs = [];
  let conditioningSessions = 0;
  let conditioningDistanceKm = 0;
  let conditioningSeconds = 0;

  for (const date of dates) {
    const slots = index.allByDate.get(date) || [];
    const day = contextDay(date, slots, {
      detail,
      include,
      notes: include.notes === true,
      state,
    });
    if (day) allDays.push(day);
    for (const slot of slots) {
      if (include.liftingHistory !== false) {
        for (const [name, sets] of Object.entries(slot?.lifts || {})) {
          if (!Array.isArray(sets)) continue;
          for (const set of sets) {
            if (!set || typeof set !== 'object') continue;
            if (!isValidWorkingSet(set) && !(hasSetCalculation(set) && calculateSet(set).partial)) continue;
            const calc = hasSetCalculation(set) ? calculateSet(set) : null;
            windowSets.push({ date, exercise: name, set, calc });
            if (set.isPR === true) {
              prs.push({
                date,
                exercise: name,
                kind: set.prKind ? String(set.prKind) : 'record',
                summary: setSummary(set),
                ...(calc?.e1rm?.eligible ? { estimated1rm: round1(calc.e1rm.value) } : {}),
              });
            }
          }
        }
      }
      if (include.conditioning !== false) {
        const run = slot?.run;
        if (run) {
          conditioningSessions += 1;
          conditioningDistanceKm += Number(run.dist) || 0;
          conditioningSeconds += parseDurationSeconds(run.time) || 0;
        }
      }
    }
  }
  prs.sort((a, b) => b.date.localeCompare(a.date) || a.exercise.localeCompare(b.exercise) || a.kind.localeCompare(b.kind));

  const profile = {
    ...(include.goals !== false ? {
      fitnessGoal: settings.fitnessGoal || 'hybrid',
      weightGoal: settings.weightGoal || 'maintain',
      fitnessLevel: settings.fitnessLevel || 'intermediate',
      equipmentTier: settings.equipmentTier || 'gym',
    } : {}),
    weekStartDay: settings.weekStartDay === 'sun' ? 'sun' : 'mon',
    units: {
      // ST6: values in this file are canonical kilograms, so the declared unit
      // is the DATA unit, not the athlete's display preference.
      weight: 'kg',
      distance: settings.distanceUnit === 'mi' ? 'mi' : 'km',
      measurements: settings.measurementUnit === 'in' ? 'in' : 'cm',
    },
    modules: Object.fromEntries(['running', 'fasting', 'health', 'recovery'].map((id) => [id, moduleEnabled(state, id)])),
    ...(include.equipment !== false ? {
      equipment: Object.entries(settings.equipment || {})
        .filter(([, owned]) => owned === true)
        .map(([name]) => name),
      ...(settings.progressionIncrement != null ? { progressionIncrementKg: numberOrNull(settings.progressionIncrement) } : {}),
    } : {}),
  };

  const includeProgress = ['progression', 'prs', 'volume', 'muscleDistribution', 'conditioning']
    .some((key) => include[key] !== false);
  /** @type {Record<string, any>} */
  const progress = {};
  if (include.volume !== false) {
    progress.weeklyVolume = series.map((entry) => ({
      weekStart: entry.weekStart,
      sessions: entry.sessions,
      volumeKg: entry.volumeKg,
    }));
  }
  if (include.conditioning !== false) {
    progress.conditioning = {
      sessions: conditioningSessions,
      distanceKm: round1(conditioningDistanceKm),
      seconds: Math.round(conditioningSeconds),
    };
  }
  if (include.prs !== false) {
    progress.prs = prs.slice(0, 40);
    progress.prsOmitted = Math.max(0, prs.length - 40);
  }
  if (include.progression !== false) {
    /** @type {Map<string, {exercise:string, workingSets:number, bestEstimated1rm:number|null, prs:number}>} */
    const byExercise = new Map();
    for (const entry of windowSets) {
      const current = byExercise.get(entry.exercise) || {
        exercise: entry.exercise, workingSets: 0, bestEstimated1rm: null, prs: 0,
      };
      if (isValidWorkingSet(entry.set)) current.workingSets += 1;
      if (entry.set.isPR === true) current.prs += 1;
      const estimate = entry.calc?.e1rm?.eligible ? Number(entry.calc.e1rm.value) : 0;
      if (estimate > 0 && (current.bestEstimated1rm == null || estimate > current.bestEstimated1rm)) {
        current.bestEstimated1rm = round1(estimate);
      }
      byExercise.set(entry.exercise, current);
    }
    progress.progression = {
      planStyle: options.program?.progressionStyle || null,
      exercises: [...byExercise.values()]
        .sort((a, b) => a.exercise.localeCompare(b.exercise))
        .slice(0, 60),
    };
  }
  if (include.muscleDistribution !== false) {
    try {
      const muscleModel = buildMuscleModel(state, { range: { startISO: windowStart, endISO: windowEnd } });
      progress.muscleDistribution = (muscleModel.muscles || []).slice(0, 20).map((muscle) => ({
        muscle: muscle.key,
        label: muscle.label,
        creditedSets: muscle.sets,
        sharePct: muscle.sharePct,
        weeklyAverage: muscle.weeklyAverage,
      }));
    } catch {
      progress.muscleDistribution = [];
    }
  }

  const weeklySeries = series.map((entry) => {
    const copy = /** @type {Record<string, any>} */ ({ ...entry });
    if (include.volume === false) delete copy.volumeKg;
    if (include.conditioning === false) delete copy.distanceKm;
    return copy;
  });

  const context = {
    format: TRAINING_CONTEXT_FORMAT,
    version: TRAINING_CONTEXT_VERSION,
    generated: today,
    options: {
      detail,
      include: { ...include },
      range: range.mode === 'custom'
        ? { mode: 'custom', start: range.fromISO, end: range.toISO, days: range.days }
        : { mode: 'weeks', weeks: range.weeks, days: range.days },
    },
    privacy: {
      nameIncluded: false,
      notesIncluded: include.notes === true,
      gpsIncluded: false,
      photosIncluded: false,
      healthRecordsIncluded: false,
    },
    profile,
    body: include.goals !== false && latestWeight
      ? { weight: latestWeight.weight, unit: 'kg', ...(settings.targetWeight != null ? { targetWeight: settings.targetWeight } : {}) }
      : null,
    activePlan: include.activePlan !== false ? contextPlan(state, options.program) : null,
    ...(include.conventions !== false ? { conventions: conventionFacts() } : {}),
    ...(include.workload !== false ? { workload: workloadFacts() } : {}),
    ...(includeProgress ? { progress } : {}),
    recent: {
      weeks: weeklySeries,
      trainingDays: allDays.slice(0, maxSessions),
      trainingDaysInWindow: allDays.length,
      trainingDaysOmitted: Math.max(0, allDays.length - maxSessions),
      window: {
        start: windowStart,
        end: windowEnd,
        ...(range.mode === 'custom' ? { days: range.days } : { weeks: range.weeks }),
      },
      ...(include.notes === true ? {
        exerciseNotes: (() => {
          const prefs = state?.settings?.exercisePrefs;
          if (!prefs || typeof prefs !== 'object') return [];
          /** @type {any[]} */
          const notes = [];
          for (const name of [...new Set(windowSets.map((entry) => entry.exercise))].sort()) {
            const note = noteText(prefs?.[exerciseConfigKey(name)]?.note, 200);
            if (note) notes.push({ exercise: name, note });
          }
          return notes;
        })(),
      } : {}),
    },
  };
  // Keep the exerciseNotes block empty when no note exists anywhere, so an
  // opt-in with nothing written adds no noise to the payload.
  if (context.recent.exerciseNotes && !context.recent.exerciseNotes.length) delete context.recent.exerciseNotes;
  return context;
}

/** A portable, dated filename (JSON by default; `.md` for the Markdown brief). */
export function trainingContextFilename(todayISO = todayKey(), options = {}) {
  const date = localDayKey(todayISO) || todayKey();
  const format = options.format === 'markdown' || options.format === 'md' ? 'md' : 'json';
  return `openhybrid-training-context-${date}.${format}`;
}

function mdEscape(value) {
  // Escape existing backslashes first so a trailing backslash cannot consume
  // the table-cell pipe escape (CodeQL js/incomplete-sanitization).
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ');
}

function setLine(set) {
  if (!set) return '';
  const bits = [];
  if (set.sides && (set.sides.left || set.sides.right)) {
    const sideText = (key) => {
      const side = set.sides[key];
      if (!side) return '—';
      const weight = side.weight ? `${side.weight} kg` : '';
      const value = side.seconds ? `${side.seconds}s` : side.metres ? `${side.metres}m` : `${side.reps ?? '?'} reps`;
      const effort = side.rir != null ? ` RIR ${side.rir}` : side.rpe != null ? ` RPE ${side.rpe}` : '';
      return `${[weight, value].filter(Boolean).join(' × ')}${effort}${side.completed ? '' : ' (not completed)'}`;
    };
    bits.push(`L ${sideText('left')} · R ${sideText('right')}`);
    if (set.partial) bits.push('partial');
  } else {
    let load = '';
    if (set.loadMode === 'assisted') {
      load = set.assistKg != null
        ? `assist ${set.assistKg} kg${set.band ? ` · band ${set.band}` : ''}`
        : (set.band ? `assisted · band ${set.band}` : 'assisted');
    } else if (set.loadMode === 'banded') {
      load = set.weight > 0
        ? `${set.weight} kg band${set.band ? ` ${set.band}` : ''}`
        : (set.band ? `band ${set.band}` : 'band');
    } else if (set.loadMode === 'bodyweight') {
      load = set.weight > 0 ? `${set.weight} kg added` : 'bodyweight';
    } else if (set.weight > 0 || set.weight === 0) {
      load = `${set.weight} kg`;
    }
    const effort = set.rir != null ? `RIR ${set.rir}` : set.rpe != null ? `RPE ${set.rpe}` : '';
    const shape = set.seconds != null ? `${set.seconds}s` : set.metres != null ? `${set.metres} m` : `${set.reps ?? '?'} reps`;
    bits.push([load, shape].filter(Boolean).join(' × '));
    if (effort) bits.push(effort);
    if (set.failure) bits.push('failure');
    if (set.basis && set.weight > 0) bits.push(`basis: ${set.basis}`);
    if (set.partial) bits.push('partial');
  }
  if (set.note) bits.push(`note: ${set.note}`);
  return bits.filter(Boolean).join(' · ');
}

/**
 * Deterministic Markdown brief from a built context object. Pure and offline:
 * the Settings sheet and the programme-request prompt share this formatter.
 * @param {any} context
 */
export function buildTrainingContextMarkdown(context) {
  if (!context || typeof context !== 'object') return '';
  const lines = [];
  const range = context.recent?.window || {};
  const opts = context.options || {};
  lines.push('# openHybrid training context');
  lines.push('');
  lines.push(`- Generated: ${context.generated || ''}`);
  lines.push(`- Format: ${context.format} v${context.version}`);
  if (range.start && range.end) lines.push(`- Range: ${range.start} to ${range.end}${range.weeks ? ` (${range.weeks} weeks)` : range.days ? ` (${range.days} days)` : ''}`);
  if (opts.detail) lines.push(`- Detail: ${opts.detail}`);
  lines.push('- Privacy: no athlete name, routes, photos, health records or account identifiers. Notes are excluded unless explicitly opted in.');
  lines.push('');

  const profile = context.profile || {};
  const hasGoals = profile.fitnessGoal || profile.weightGoal || profile.fitnessLevel || profile.equipmentTier;
  if (hasGoals || context.body) {
    lines.push('## Goals and profile');
    if (profile.fitnessGoal) lines.push(`- Goal: ${profile.fitnessGoal}${profile.weightGoal ? ` · weight goal: ${profile.weightGoal}` : ''}`);
    if (profile.fitnessLevel) lines.push(`- Training level: ${profile.fitnessLevel}${profile.equipmentTier ? ` · equipment tier: ${profile.equipmentTier}` : ''}`);
    if (context.body?.weight != null) lines.push(`- Latest body weight: ${context.body.weight} kg${context.body.targetWeight != null ? ` · target ${context.body.targetWeight} kg` : ''}`);
    lines.push('');
  }
  if (profile.equipment || profile.units) {
    lines.push('## Equipment and units');
    if (Array.isArray(profile.equipment)) lines.push(`- Equipment: ${profile.equipment.length ? profile.equipment.join(', ') : 'bodyweight / none selected'}`);
    if (profile.progressionIncrementKg != null) lines.push(`- Default progression step: ${profile.progressionIncrementKg} kg`);
    if (profile.units) lines.push(`- Data units: weight ${profile.units.weight}, distance ${profile.units.distance}, measurements ${profile.units.measurements}`);
    lines.push('');
  }
  if (context.activePlan) {
    const plan = context.activePlan;
    lines.push(`## Active plan: ${plan.name || 'Plan'} (week ${plan.week || '?'} of ${plan.totalWeeks || '?'}${plan.progressionStyle ? `, progression: ${plan.progressionStyle}` : ''})`);
    lines.push('');
    for (const [day, entry] of Object.entries(plan.days || {})) {
      lines.push(`### ${day} — ${entry.title || 'Training'}`);
      for (const lift of entry.lifts || []) {
        const shapeValue = lift.mode === 'time' && lift.sec != null
          ? `${lift.sec}s`
          : lift.mode === 'distance' && lift.dist != null ? `${lift.dist} m` : lift.reps;
        const parts = [`${lift.sets} × ${shapeValue}`];
        if (lift.weight != null) parts.push(`@ ${lift.weight} kg`);
        if (lift.mode) parts.push(`(${lift.mode})`);
        if (lift.loadMode && lift.loadMode !== 'weighted') parts.push(lift.loadMode);
        if (lift.basis && lift.basis !== 'total') parts.push(`basis ${lift.basis}`);
        if (lift.assistKg != null) parts.push(`assist ${lift.assistKg} kg`);
        if (lift.loadModel) {
          const convention = [];
          if (lift.loadModel.loadClass && lift.loadModel.loadClass !== 'external-load') convention.push(lift.loadModel.loadClass);
          if (lift.loadModel.laterality && lift.loadModel.laterality !== 'bilateral') convention.push(lift.loadModel.laterality);
          if (Number(lift.loadModel.implementsMovedPerRep) > 1) {
            convention.push(`${lift.loadModel.weightEntry === 'per-implement' ? 'per implement' : 'combined total'} ×${lift.loadModel.implementsMovedPerRep}`);
          }
          if (lift.loadModel.sideLogging === 'independent') convention.push('L/R separate');
          if (convention.length) parts.push(`convention: ${convention.join(', ')}`);
        }
        if (lift.targetRirMin != null) parts.push(`RIR ${lift.targetRirMax != null && lift.targetRirMax !== lift.targetRirMin ? `${lift.targetRirMin}–${lift.targetRirMax}` : lift.targetRirMin}`);
        if (lift.restSec != null) parts.push(`rest ${lift.restSec}s`);
        lines.push(`- ${lift.name}: ${parts.join(' · ')}`);
      }
      lines.push('');
    }
  }
  if (context.conventions) {
    lines.push('## Convention and calculation facts');
    for (const [key, value] of Object.entries(context.conventions)) lines.push(`- ${key}: ${value}`);
    lines.push('');
  }
  const recent = context.recent || {};
  const days = Array.isArray(recent.trainingDays) ? recent.trainingDays : [];
  lines.push(`## Recent training (${days.length} shown of ${recent.trainingDaysInWindow ?? days.length} dated sessions in window)`);
  lines.push('');
  if (!days.length) lines.push('- No dated sessions in the selected window.');
  for (const day of days) {
    lines.push(`### ${day.date}`);
    for (const entry of day.exercises || []) {
      for (const set of entry.sets || []) lines.push(`- ${entry.name}: ${setLine(set)}`);
    }
    if (day.run) lines.push(`- Run (${day.run.type || 'run'}): ${day.run.distanceKm} km${day.run.seconds ? ` · ${day.run.seconds}s` : ''}`);
    for (const note of day.notes || []) lines.push(`- Session note: ${note}`);
    lines.push('');
  }
  if (recent.exerciseNotes?.length) {
    lines.push('### Exercise notes');
    for (const entry of recent.exerciseNotes) lines.push(`- ${entry.exercise}: ${entry.note}`);
    lines.push('');
  }
  const progress = context.progress || {};
  if (Array.isArray(progress.weeklyVolume)) {
    lines.push('## Weekly volume');
    lines.push('');
    lines.push('| Week starting | Sessions | Volume (kg) |');
    lines.push('| --- | --- | --- |');
    for (const week of progress.weeklyVolume) lines.push(`| ${week.weekStart} | ${week.sessions} | ${week.volumeKg} |`);
    lines.push('');
  }
  if (progress.conditioning) {
    lines.push('## Conditioning');
    lines.push(`- ${progress.conditioning.sessions} run session${progress.conditioning.sessions === 1 ? '' : 's'} · ${progress.conditioning.distanceKm} km · ${progress.conditioning.seconds}s`);
    lines.push('');
  }
  if (Array.isArray(progress.prs)) {
    lines.push('## PR flags in window');
    if (!progress.prs.length) lines.push('- None recorded in this window.');
    for (const pr of progress.prs) lines.push(`- ${pr.date} · ${pr.exercise} · ${pr.kind} · ${pr.summary}${pr.estimated1rm ? ` · e1RM ~${pr.estimated1rm} kg` : ''}`);
    if (progress.prsOmitted) lines.push(`- …and ${progress.prsOmitted} more omitted.`);
    lines.push('');
  }
  if (progress.progression?.exercises?.length) {
    lines.push('## Progression evidence');
    if (progress.progression.planStyle) lines.push(`- Plan progression style: ${progress.progression.planStyle}`);
    for (const row of progress.progression.exercises) {
      lines.push(`- ${row.exercise}: ${row.workingSets} working set${row.workingSets === 1 ? '' : 's'}${row.bestEstimated1rm != null ? ` · best estimated 1RM ~${row.bestEstimated1rm} kg` : ''}${row.prs ? ` · ${row.prs} PR flag${row.prs === 1 ? '' : 's'}` : ''}`);
    }
    lines.push('');
  }
  if (Array.isArray(progress.muscleDistribution)) {
    lines.push('## Muscle distribution (credited working sets)');
    if (!progress.muscleDistribution.length) lines.push('- No mapped working sets in this window.');
    for (const row of progress.muscleDistribution) lines.push(`- ${row.label || row.muscle}: ${row.creditedSets} credited sets (${row.sharePct}% share, ${row.weeklyAverage}/week)`);
    lines.push('');
  }
  if (context.workload) {
    lines.push('## Data quality and uncertainty');
    for (const line of context.workload.measured || []) lines.push(`- Measured: ${line}`);
    for (const line of context.workload.estimated || []) lines.push(`- Estimated: ${line}`);
    for (const line of context.workload.uncertainties || []) lines.push(`- Uncertainty: ${line}`);
    lines.push('');
  }
  lines.push('---');
  lines.push('Generated offline by openHybrid. This is training context, not a backup.');
  return lines.join('\n');
}

/** Escape helper used by tests only; kept local to avoid importing DOM utils. */
export function contextMarkdownCell(value) {
  return mdEscape(value);
}
