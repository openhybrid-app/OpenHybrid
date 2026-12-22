// @ts-check
// =============================================================================
// PROGRAMME STUDIO MODELS (js/programs/studio-model.js)
//
// Pure analysis and presentation helpers for Plans 2.0:
//   • draft / imported detection for My plans;
//   • weekly training pattern, projected volume and muscle map for programme
//     detail (clearly projected, never completed evidence);
//   • live builder analysis using the same liftTarget/preview owners the logger
//     uses;
//   • honest next-milestone copy from the authored week phases.
// No DOM, no storage, no state mutation.
// =============================================================================
import { CATEGORIES } from './catalog.js';
import { resolveExercise, equipmentLabel, canonicalExerciseId } from '../exercises/catalog.js';
import { MUSCLE_LABELS } from '../analytics/calculations/volume-landmarks.js';
import { MUSCLE_REGIONS } from '../home/session-muscles.js';
import { projectProgramMuscleCredits, hasExplicitMusclePriorities } from '../analytics/volume-guide.js';
import {
  EDITOR_DAYS, EDITOR_DAY_LABELS, dayTrainingSummary, previewProgramWeek, validateProgramDraft,
} from './editor-model.js';
import { isRunPlanned } from './editor-model.js';
import { resolveProgramPhase } from './phase.js';
import { getPrescriptionTarget } from '../schema.js';
import { weekKeys } from './progression.js';
import { dayBlueprintForWeek, weekDays } from './week-overrides.js';

export const PLAN_DAY_LABELS = EDITOR_DAY_LABELS;
export const PLAN_DAYS = EDITOR_DAYS;

function safeObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

/** A plan with no training day is a draft, never an activatable programme. */
export function isDraftProgram(program) {
  if (!program || typeof program !== 'object') return true;
  return EDITOR_DAYS.every((day) => {
    const summary = dayTrainingSummary(program.days?.[day]);
    return !summary.training;
  });
}

export function isImportedProgram(program) {
  return !!(program && typeof program === 'object' && (program.importedAt || program.source === 'imported'));
}

/** True when the programme has at least one run/conditioning prescription. */
export function hasConditioning(program) {
  return EDITOR_DAYS.some((day) => {
    const blueprint = program?.days?.[day];
    return !!blueprint && (isRunPlanned(blueprint.runs) || dayTrainingSummary(blueprint).hasRun);
  });
}

/**
 * Projected muscle credits shaped for the protected body map renderer. This is
 * schedule credit, not completed training evidence; callers label it as
 * projected.
 * @param {any} program
 * @param {string|number} [weekKey]
 * @returns {{ muscles: any[], top: any[], regions: Record<string, number>, hasData: boolean, deload: boolean, rows: {id:string,label:string,credit:number,direct:number,indirect:number,primary:boolean}[] }}
 */
export function projectedMuscleMap(program, weekKey = '1') {
  let projection;
  try { projection = projectProgramMuscleCredits(program, String(weekKey)); }
  catch { return { muscles: [], top: [], regions: {}, hasData: false, deload: false, rows: [] }; }
  const rows = Object.entries(projection.muscles || {}).map(([id, row]) => ({
    id,
    label: MUSCLE_LABELS[id] || id,
    credit: Number(row.total) || 0,
    direct: Number(row.direct) || 0,
    indirect: Number(row.indirect) || 0,
    primary: Number(row.direct) > 0,
  })).filter((row) => row.credit > 0);
  const max = Math.max(0, ...rows.map((row) => row.credit));
  const muscles = rows
    .map((row) => ({
      id: row.id,
      label: row.label,
      credit: row.credit,
      intensity: max > 0 ? row.credit / max : 0,
      primary: row.primary,
    }))
    .sort((a, b) => b.credit - a.credit || a.label.localeCompare(b.label));
  /** @type {Record<string, number>} */
  const regions = {};
  for (const muscle of muscles) {
    for (const region of MUSCLE_REGIONS[muscle.id] || []) {
      regions[region] = Math.max(regions[region] || 0, muscle.intensity);
    }
  }
  return {
    muscles,
    top: muscles.slice(0, 6),
    regions,
    hasData: muscles.length > 0,
    deload: !!projection.deload,
    rows: rows.sort((a, b) => b.credit - a.credit || a.label.localeCompare(b.label)),
  };
}

/**
 * Projected weekly training volume and muscle distribution for one week.
 * @param {any} program
 * @param {string|number} weekKey
 */
export function programMuscleSummary(program, weekKey = '1') {
  const map = projectedMuscleMap(program, weekKey);
  const direct = map.rows.reduce((sum, row) => sum + row.direct, 0);
  const indirect = map.rows.reduce((sum, row) => sum + row.indirect, 0);
  const weekPreview = previewProgramWeek(program, String(weekKey));
  const workingSets = weekPreview.reduce((total, day) => total + day.lifts.reduce((n, lift) => n + (Number(lift.sets) || 0), 0), 0);
  return {
    weekKey: String(weekKey),
    deload: map.deload,
    muscles: map,
    topMuscles: map.rows.slice(0, 6),
    directCredits: Math.round(direct * 10) / 10,
    indirectCredits: Math.round(indirect * 10) / 10,
    workingSets,
    exercises: new Set(weekPreview.flatMap((day) => day.lifts.map((lift) => canonicalExerciseId(lift.name) || lift.name))).size,
  };
}

/**
 * The seven-day pattern used by the active-plan hero and detail preview.
 * @param {any} program
 * @param {string|number} weekKey
 */
export function programWeeklyPattern(program, weekKey = '1') {
  const preview = previewProgramWeek(program, String(weekKey));
  return EDITOR_DAYS.map((key, index) => {
    const day = preview.find((entry) => entry.key === key) || preview[index];
    const blueprint = dayBlueprintForWeek(program, weekKey, key) || {};
    const lifts = day?.lifts || [];
    const run = day?.run || null;
    const isRest = !lifts.length && !run;
    const type = !isRest && lifts.length && run ? 'hybrid' : !isRest && run ? 'running' : !isRest ? 'strength' : 'rest';
    return {
      day: key,
      short: EDITOR_DAY_LABELS[key].slice(0, 3),
      full: EDITOR_DAY_LABELS[key],
      title: day?.title || (isRest ? 'Rest' : 'Training'),
      type,
      isRest,
      liftCount: lifts.length,
      sets: lifts.reduce((total, lift) => total + (Number(lift.sets) || 0), 0),
      run,
      summary: isRest ? 'Rest day' : [lifts.length ? `${lifts.length} exercise${lifts.length === 1 ? '' : 's'}` : '', run || ''].filter(Boolean).join(' · '),
      lifts,
    };
  });
}

/**
 * How often each exercise appears across the programme week.
 * @param {any} program
 * @param {string|number} weekKey
 */
export function exerciseFrequency(program, weekKey = '1') {
  const week = previewProgramWeek(program, String(weekKey));
  /** @type {Map<string, { name:string, count:number, days:string[], sets:number }>} */
  const byLift = new Map();
  for (const day of week) {
    for (const lift of day.lifts) {
      const id = canonicalExerciseId(lift.name) || String(lift.name);
      const current = byLift.get(id) || { name: lift.name, count: 0, days: [], sets: 0 };
      current.count += 1;
      current.days.push(day.key);
      current.sets += Number(lift.sets) || 0;
      byLift.set(id, current);
    }
  }
  return [...byLift.values()].sort((a, b) => b.count - a.count || b.sets - a.sets || a.name.localeCompare(b.name));
}

/**
 * Equipment needed, with provenance. Declared metadata wins; otherwise the
 * catalogue equipment of the selected lifts is inferred and explicitly marked.
 * @param {any} program
 */
export function programEquipmentRequirement(program) {
  const declared = Array.isArray(program?.equipment) ? program.equipment.filter((item) => typeof item === 'string' && item.trim()) : [];
  if (declared.length) {
    return { source: 'declared', items: [...new Set(declared)], unknownExercises: [] };
  }
  const items = new Set();
  const unknownExercises = [];
  const week = previewProgramWeek(program, '1');
  for (const day of week) {
    for (const lift of day.lifts) {
      const info = resolveExercise(lift.name);
      if (!info) { unknownExercises.push(lift.name); continue; }
      for (const item of info.equipment || []) items.add(item);
    }
  }
  return {
    source: items.size ? 'inferred' : 'none',
    items: [...items].sort(),
    unknownExercises: [...new Set(unknownExercises)].slice(0, 8),
  };
}

/**
 * Authored next milestone: next deload/phase change, block end, or simple
 * current week. Never invents a date or an unstated adaptation.
 */
export function programNextMilestone(program, currentWeek = 1) {
  const current = Math.max(1, parseInt(String(currentWeek || 1), 10) || 1);
  const total = Math.max(1, parseInt(String(program?.totalWeeks || program?.durationWeeks || 1), 10) || 1);
  if (current >= total) return { label: 'Final week of the programme', week: total, kind: 'final' };
  const mods = safeObject(program?.weeklyVolModifiers);
  const phaseAt = (week) => String(mods[String(week)]?.intensityLabel || '').trim();
  const currentPhase = resolveProgramPhase(program, current);
  const currentLabel = phaseAt(current) || currentPhase.label;
  for (let week = current + 1; week <= total; week += 1) {
    const next = resolveProgramPhase(program, week);
    const label = phaseAt(week);
    if (next.isDeload && !currentPhase.isDeload) {
      return {
        label: `Deload in ${week - current} week${week - current === 1 ? '' : 's'} · Week ${week}`,
        week,
        kind: 'deload',
      };
    }
    if (label && currentLabel && label !== currentLabel) {
      return {
        label: `Next phase: ${label} · Week ${week}`,
        week,
        kind: 'phase',
      };
    }
  }
  return { label: `Ends after Week ${total}`, week: total, kind: 'end' };
}

/**
 * Live programme analysis while building. Reuses the lecture preview/liftTarget
 * resolver and volume projection owners.
 * @param {any} program
 * @param {{ weekKey?: string|number }} [options]
 */
export function analyseProgramDraft(program, options = {}) {
  const weekKey = String(options.weekKey || '1');
  const week = previewProgramWeek(program, weekKey);
  const summary = programMuscleSummary(program, weekKey);
  const effectiveDays = weekDays(program, weekKey);
  const trainingDays = EDITOR_DAYS.filter((day) => dayTrainingSummary(effectiveDays?.[day]).training);
  const restDays = EDITOR_DAYS.filter((day) => !dayTrainingSummary(effectiveDays?.[day]).training);
  const frequency = exerciseFrequency(program, weekKey);
  const repeated = frequency.filter((entry) => entry.count > 1);
  const equipment = programEquipmentRequirement(program);
  const issues = validateProgramDraft(program);
  const days = week.map((day) => {
    const lifts = day.lifts || [];
    const sets = lifts.reduce((total, lift) => total + (Number(lift.sets) || 0), 0);
    const estimates = lifts.map((lift) => ({ sets: Number(lift.sets) || 0 }));
    // A conservative in-editor estimate: 6 min setup + each set ~40 s work and
    // its resolved rest (default 90 s). Clearly labelled as an estimate.
    const restTargets = weekDaysRestTargets(program, day.key, weekKey);
    const totalRest = restTargets.reduce((total, item) => total + item.sets * item.restSec, 0);
    const totalSets = estimates.reduce((total, item) => total + item.sets, 0);
    const minutes = totalSets > 0 ? Math.max(10, Math.round(((6 * 60) + totalSets * 40 + totalRest) / 60 / 5) * 5) : null;
    return {
      day: day.key,
      title: day.title,
      isRest: !lifts.length && !day.run,
      lifts: lifts.length,
      sets,
      run: day.run,
      minutes,
    };
  });
  const totalWorkingSets = days.reduce((total, day) => total + day.sets, 0);
  const knownDurations = days.filter((day) => day.minutes != null);
  const averageMinutes = knownDurations.length
    ? Math.round(knownDurations.reduce((total, day) => total + day.minutes, 0) / knownDurations.length)
    : null;
  const weekSummaries = weekKeys(program).map((week) => {
    const modifier = program?.weeklyVolModifiers?.[week] || {};
    const preview = previewProgramWeek(program, week);
    const sets = preview.reduce((total, day) => total + day.lifts.reduce((n, lift) => n + (Number(lift.sets) || 0), 0), 0);
    return {
      week,
      sets: Number(modifier.sets) || 0,
      reps: modifier.reps ?? '',
      label: String(modifier.intensityLabel || '').trim(),
      totalPrescribedSets: sets,
    };
  });
  return {
    weekKey,
    trainingDays,
    restDays,
    trainingDayCount: trainingDays.length,
    restDayCount: restDays.length,
    uniqueExercises: frequency.length,
    totalWorkingSets,
    frequency,
    repeated,
    muscle: summary,
    equipment,
    equipmentKnown: equipment.items.length > 0,
    days,
    averageMinutes,
    weekSummaries,
    issues,
    errors: issues.filter((issue) => issue.level === 'error'),
    warnings: issues.filter((issue) => issue.level === 'warning'),
    hasMusclePriorities: hasExplicitMusclePriorities({ settings: {} }),
  };
}

function weekDaysRestTargets(program, dayKey, weekKey) {
  const week = previewProgramWeek(program, weekKey);
  const day = week.find((entry) => entry.key === dayKey);
  const blueprint = dayBlueprintForWeek(program, weekKey, dayKey);
  const lifts = Array.isArray(day?.lifts) ? day.lifts : [];
  return lifts.map((lift) => {
    const name = typeof lift === 'string' ? lift : lift.name;
    const raw = getPrescriptionTarget(program, weekKey, dayKey, name);
    const restSec = Number(raw?.restSec) > 0 ? Number(raw.restSec) : 90;
    return { sets: Number(lift.sets) || Number(raw?.sets) || 3, restSec };
  });
}

/** Category label for a plan's metadata. */
export function categoryLabel(program) {
  const raw = String(program?.category || '').trim();
  if (!raw) return String(program?.dossier?.focus || 'Training');
  return CATEGORIES[raw]?.label || raw.replace(/_/g, ' ');
}

/** Display label for an equipment token. */
export function equipmentLabels(tokens) {
  return (Array.isArray(tokens) ? tokens : []).map((token) => equipmentLabel(token) || String(token).replace(/-/g, ' '));
}
