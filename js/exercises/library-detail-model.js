// @ts-check
// =============================================================================
// EXERCISE LIBRARY DETAIL MODEL (js/exercises/library-detail-model.js)
// — Roadmap §25 / EX2 + Exercise Library 2.0
//
// PURE. The pushed detail's facts all come from canonical owners:
//   • performance: `buildExerciseDetailModel` (history, PRs, chart, comparison)
//   • anatomy: qualitative catalogue credits (`exerciseMuscleBreakdown`)
//   • technique: reviewed structured content (`getExerciseTechnique`)
//   • alternatives: `getAlternativeSuggestions` (explainable, no transfers)
//   • prefs/setups: existing exercise preference and setup owners
// No second PR rule, no invented dates, no e1RM for unsuitable exercise types.
// =============================================================================
import {
  EXERCISE_CATEGORY_LABELS, equipmentLabel, exerciseStatForName, movementLabel,
  primaryMuscleGroups, resolveExercise, MUSCLE_GROUPS,
} from './catalog.js';
import { buildExerciseDetailModel } from '../analytics/exercise-detail.js';
import { isE1rmExercise } from '../strength/e1rm.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';
import { weightUnitLabel } from '../workout/units.js';
import { exercisePerformanceHistory } from '../workout/exercise-history.js';
import { setCalculationCohort } from '../workout/set-calculator.js';
import { setModeOf, setSummary, isRepSet } from '../set-utils.js';
import { effortForSet, formatEffort, normalizeEffortMode } from '../workout/effort.js';
import { getExercisePrefs } from '../workout/exercise-prefs.js';
import { loadModelForExercise } from '../workout/load-mode.js';
import { readExerciseSetupState } from '../workout/exercise-setups.js';
import { progressionStyleLabel, isProgressionStyle } from '../programs/progression-style.js';
import { safeExternalHttpUrl } from '../util.js';
import { readAvailableEquipment } from '../equipment-profiles.js';
import { exerciseMuscleBreakdown, exerciseAnatomySummary } from './anatomy-model.js';
import { getExerciseTechnique } from './technique.js';
import { getAlternativeSuggestions } from '../workout/substitutions.js';
import {
  CUSTOM_LOAD_TYPE_LABELS, CUSTOM_RECORDING_TYPE_LABELS, readCustomExerciseProfile,
} from './custom-exercises.js';
import { recentlyPerformedExercises } from './library-model.js';

export const DETAIL_RANGES = Object.freeze([
  ['all', 'All'],
  ['1y', '1Y'],
  ['3m', '3M'],
  ['30d', '30D'],
]);

const LOAD_CLASS_LABELS = Object.freeze({
  'external-load': 'External load',
  'bodyweight-only': 'Bodyweight only',
  'weighted-bodyweight': 'Bodyweight + added weight',
  'assisted-bodyweight': 'Assisted bodyweight',
});

/** @param {string} value */
function humanise(value) {
  return String(value || '')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** @param {any} set @param {string} unit */
function displaySetText(set, unit) {
  const weightKg = parseFloat(set?.w) || 0;
  const assistKg = parseFloat(set?.assistKg) || 0;
  const converted = {
    ...set,
    w: weightKg > 0 ? String(Math.round(fromCanonicalWeight(weightKg, unit) * 100) / 100) : '',
    assistKg: assistKg > 0 ? String(Math.round(fromCanonicalWeight(assistKg, unit) * 100) / 100) : '',
  };
  return setSummary(converted, unit);
}

/** @param {any[]} sets */
function shapeOfSets(sets) {
  return (sets || []).every((set) => !isRepSet(set)) ? setModeOf((sets || [])[0]) : 'reps';
}

/** @param {any} row */
function sessionCohort(row) {
  const cohorts = new Set(
    (Array.isArray(row?.workingSets) ? row.workingSets : []).map((set) => setCalculationCohort(set)),
  );
  return cohorts.size === 1 ? [...cohorts][0] : null;
}

/** @param {any} state @param {string} name @param {string} unit */
function buildPrefsModel(state, name, unit) {
  const prefs = getExercisePrefs(state, name);
  const setupState = readExerciseSetupState(state, name);
  const targetRirMin = Number(prefs.targetRirMin);
  const targetRirMax = Number(prefs.targetRirMax);
  const hasEffort = Number.isFinite(targetRirMin) && Number.isFinite(targetRirMax)
    && targetRirMin >= 0 && targetRirMax >= 0;
  const restRaw = state?.settings?.restOverrides?.[name];
  const restSeconds = Number.isFinite(Number(restRaw)) ? Number(restRaw) : null;
  return {
    note: String(prefs.note || '').trim(),
    link: safeExternalHttpUrl(prefs.link) || '',
    progressionStyle: isProgressionStyle(prefs.progressionStyle)
      ? progressionStyleLabel(prefs.progressionStyle) : '',
    effortTarget: hasEffort
      ? `RIR ${targetRirMin}${targetRirMax !== targetRirMin ? `–${targetRirMax}` : ''}`
      : '',
    restOverride: restSeconds != null && restSeconds > 0
      ? `${Math.round(restSeconds)}s override` : '',
    setupCount: setupState.selectable.length,
    archivedSetupCount: setupState.setups.filter((setup) => setup.archived).length,
    activeSetup: setupState.active ? setupState.active.name : '',
    unit,
  };
}

/** @param {any} state @param {string} name @param {any} item @param {any} customProfile */
function buildCharacteristics(state, name, item, customProfile) {
  const model = loadModelForExercise(name, state);
  const bodyweight = item
    ? item.bodyweight === true || item.equipment.includes('bodyweight')
    : customProfile?.loadType === 'bodyweight-only'
      || customProfile?.loadType === 'weighted-bodyweight'
      || customProfile?.loadType === 'assisted-bodyweight';
  const unilateral = item ? item.unilateral === true : customProfile?.unilateral === true;
  const compound = item ? item.compound === true : false;
  const traits = [];
  if (item) traits.push(compound ? 'Compound' : 'Isolation');
  if (unilateral) traits.push('Unilateral');
  if (bodyweight) traits.push('Bodyweight');
  if (model.loadClass === 'assisted-bodyweight') traits.push('Assisted');
  const recordingType = customProfile?.recordingType || model.defaultShape || 'reps';
  return {
    movementLabel: item ? movementLabel(item.movement)
      : (customProfile?.movement ? movementLabel(customProfile.movement) : ''),
    categoryLabel: item ? (EXERCISE_CATEGORY_LABELS[item.category] || humanise(item.category)) : '',
    difficulty: item?.difficulty || '',
    difficultyLabel: item?.difficulty ? humanise(item.difficulty) : '',
    compound,
    unilateral,
    bodyweight,
    reviewed: Boolean(item?.instructions?.length),
    traits,
    loadClass: model.loadClass,
    loadClassLabel: customProfile?.loadType
      ? (CUSTOM_LOAD_TYPE_LABELS[customProfile.loadType] || humanise(customProfile.loadType))
      : (LOAD_CLASS_LABELS[model.loadClass] || humanise(model.loadClass)),
    recordingType,
    recordingTypeLabel: CUSTOM_RECORDING_TYPE_LABELS[recordingType] || humanise(recordingType),
    aliases: item ? [...item.aliases] : [],
  };
}

/** @param {any} state @param {string} name @param {string} unit @param {any} progress @param {any} options */
function buildPerformanceModel(state, name, unit, progress, options) {
  const requestedRange = DETAIL_RANGES.some(([id]) => id === options.range) ? String(options.range) : 'all';
  const chartModel = requestedRange === 'all'
    ? progress
    : buildExerciseDetailModel(state, name, {
      range: requestedRange,
      metric: options.metric,
      now: options.now,
    });
  const effectiveMetric = chartModel.chart.kind;
  const allRows = progress.sessions || [];
  const repsShape = progress.shape === 'reps';
  const bestWeightValue = repsShape
    ? Math.max(0, ...allRows.map((row) => Number(row.maxWeight) || 0))
    : 0;
  const bestWeightText = bestWeightValue > 0
    ? `${Math.round(bestWeightValue * 10) / 10}${unit}` : '';
  const bestReps = progress.setRecords?.bestRepsInSet || null;
  const bestRepsText = bestReps
    ? (bestReps.weight > 0
      ? `${Math.round(fromCanonicalWeight(bestReps.weight, unit) * 10) / 10}${unit} × ${bestReps.reps}`
      : `${bestReps.reps} reps`)
    : '';
  const totalVolume = Number(progress.totals?.volume) || 0;
  const e1rmValid = repsShape && isE1rmExercise(name) && progress.best?.e1rm > 0;

  // Recent working sets from the newest comparable session in the same
  // setup/calculation bucket the chart uses.
  const setupFilter = progress.setupContext.setupId;
  const rawHistory = exercisePerformanceHistory(state, name, { setupId: setupFilter });
  const comparableRows = progress.cohort == null
    ? []
    : rawHistory.filter((row) => sessionCohort(row) === progress.cohort);
  const newest = comparableRows[0] || null;
  const effortMode = normalizeEffortMode(state?.settings?.effortTrackingMode);
  const recentSets = newest
    ? (newest.workingSets || []).map((set, index) => {
      const effort = effortForSet(set);
      return {
        index: index + 1,
        text: displaySetText(set, unit),
        effort: effortMode !== 'off' && effort.rated
          ? formatEffort(set, { scale: effortMode === 'rpe' ? 'rpe' : 'rir' }) : '',
        effortRir: effort.rated ? effort.rir : null,
        effortRpe: effort.rated ? effort.rpe : null,
        failed: set?.failure === true,
        isWarmup: false,
        date: newest.date,
        dateLabel: fmtDate(newest.date),
      };
    })
    : [];

  // Setup-specific buckets: show only configured setups plus the legacy bucket
  // when it has comparable recorded history.
  const setupState = readExerciseSetupState(state, name);
  const setupRows = [];
  const setupDefinitions = [
    ...setupState.selectable,
    ...setupState.setups.filter((setup) => setup.archived),
  ];
  for (const setup of setupDefinitions) {
    const bucket = buildExerciseDetailModel(state, name, {
      range: 'all', now: options.now, setupId: setup.id,
    });
    if (!bucket.hasData) continue;
    setupRows.push({
      id: setup.id,
      name: setup.name,
      archived: setup.archived === true,
      active: setup.id === setupState.activeId,
      sessions: Number(bucket.totals?.sessions) || 0,
      bestText: bucket.bestText || '—',
      lastText: bucket.latest?.top?.text || '',
      lastDateLabel: bucket.latest?.dateLabel || '',
    });
  }
  if (setupDefinitions.length) {
    const legacyBucket = buildExerciseDetailModel(state, name, {
      range: 'all', now: options.now, setupId: null,
    });
    if (legacyBucket.hasData) {
      setupRows.push({
        id: null,
        name: 'No setup recorded',
        archived: false,
        active: setupState.activeId == null && setupState.selectable.length === 0,
        sessions: Number(legacyBucket.totals?.sessions) || 0,
        bestText: legacyBucket.bestText || '—',
        lastText: legacyBucket.latest?.top?.text || '',
        lastDateLabel: legacyBucket.latest?.dateLabel || '',
      });
    }
  }

  // Comparability explanation counts. Never claim why without the data.
  const allHistory = exercisePerformanceHistory(state, name, {});
  const mixedSetupCount = allHistory.filter((row) => row.setupComparable === false).length;
  const activeSetupId = progress.setupContext.setupId;
  const otherSetupCount = allHistory.filter((row) =>
    row.setupComparable !== false && (row.setupId ?? null) !== (activeSetupId ?? null)).length;
  const activeSetupRows = setupFilter === undefined
    ? allHistory
    : exercisePerformanceHistory(state, name, { setupId: setupFilter });
  const otherCohortCount = activeSetupRows.filter((row) =>
    progress.cohort != null && sessionCohort(row) !== progress.cohort).length;

  const seriesPoints = (chartModel.series || []).map((point) => ({
    date: point.date,
    dateLabel: point.dateLabel,
    activityId: point.activityId || null,
    value: point.value,
    isPr: point.isPr === true,
    topText: point.topText || '',
    sets: point.sets || 0,
  }));

  return {
    shape: progress.shape,
    range: requestedRange,
    ranges: DETAIL_RANGES,
    allTime: {
      sessions: Number(progress.totals?.sessions) || 0,
      sets: Number(progress.totals?.sets) || 0,
      reps: Number(progress.totals?.reps) || 0,
      volume: totalVolume,
      volumeText: totalVolume > 0 ? `${Math.round(totalVolume).toLocaleString('en-AU')}${unit}` : '',
      bestText: progress.bestText || '—',
      bestWeightText,
      bestRepsText,
      prCount: Number(progress.prCount) || 0,
      estimated1RM: e1rmValid ? `${progress.best.e1rm}${unit}` : '',
      estimated1RMValid: e1rmValid,
    },
    rangeSessions: Number(chartModel.totals?.sessions) || 0,
    rangeLabel: (DETAIL_RANGES.find(([id]) => id === requestedRange) || ['all', 'All'])[1],
    chart: {
      kind: effectiveMetric,
      available: [...(chartModel.chart.available || [])],
      unit: chartModel.chart.unit,
      points: seriesPoints,
      previousBest: chartModel.previousBest,
      previousRange: chartModel.previousRange || null,
      comparison: chartModel.comparison || null,
      rate: chartModel.rate || null,
      change: chartModel.change || null,
      rangeBest: chartModel.rangeBest
        ? { dateLabel: chartModel.rangeBest.dateLabel, value: chartModel.rangeBestValue }
        : null,
      setupLabel: chartModel.setupContext?.label || '',
      cohortLabel: chartModel.cohortLabel || '',
      historicalRecord: chartModel.recordContextDiffers === true,
    },
    recentSets,
    recentSession: newest ? { date: newest.date, dateLabel: fmtDate(newest.date) } : null,
    setupRows,
    comparability: {
      setupLabel: progress.setupContext?.label || 'No setup recorded',
      setupDisplayLabel: progress.setupContext?.displayLabel || 'No setup recorded',
      cohortLabel: progress.cohortLabel || '',
      recordContextDiffers: progress.recordContextDiffers === true,
      mixedSetupCount,
      otherSetupCount,
      otherCohortCount,
      excludedAny: mixedSetupCount > 0 || otherSetupCount > 0 || otherCohortCount > 0,
    },
  };
}

/** @param {string} iso */
function fmtDate(iso) {
  if (!iso) return '';
  const parsed = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/**
 * @typedef {Object} LibraryDetailBest
 * @property {string} text        display-ready value
 * @property {'reps'|'time'|'distance'|'e1rm'} kind
 * @property {boolean} legacy     true only for a rescued stat with no stored sets
 * @property {string} dateLabel
 * @property {number} e1rm        display-unit estimate when one exists
 */

/**
 * @typedef {Object} LibraryDetailModel
 * @property {string} name
 * @property {any|null} item      resolved catalogue entry, null for a custom lift
 * @property {boolean} custom
 * @property {boolean} reviewed
 * @property {string} categoryLabel
 * @property {string} movementLabel
 * @property {string[]} equipmentLabels
 * @property {string[]} muscleGroupLabels
 * @property {string} unit
 * @property {boolean} hasHistory
 * @property {boolean} hasSetHistory
 * @property {boolean} canOpenProgress
 * @property {LibraryDetailBest|null} best
 * @property {{text:string, dateLabel:string, sets:number}|null} last
 * @property {number} sessions
 * @property {any} [customProfile]
 * @property {any} [anatomy]
 * @property {string} [anatomySummary]
 * @property {any} [characteristics]
 * @property {any} [technique]
 * @property {any[]} [alternatives]
 * @property {any} [performance]
 * @property {any} [prefs]
 * @property {boolean} [favourite]
 */

/**
 * Build the library detail from the models that already own the facts.
 *
 * @param {any} state
 * @param {string} value
 * @param {{ now?: Date, range?: string, metric?: string }} [options]
 * @returns {LibraryDetailModel}
 */
export function buildLibraryDetailModel(state, value, options = {}) {
  const requested = String(value ?? '').trim();
  const item = requested ? resolveExercise(requested) : null;
  const name = item?.name || requested;
  if (!name) return null;
  const customProfile = item ? null : readCustomExerciseProfile(state, name);
  const custom = !item;

  // `range: 'all'` makes the Progress model's best and latest all-time. The
  // library answers "what is my best / when did I last do this?", not "in the
  // last 12 weeks"; the drilldown keeps its own remembered range when opened.
  const progress = buildExerciseDetailModel(state, name, { range: 'all', now: options.now });
  const unit = weightUnitLabel(state);
  const stat = exerciseStatForName(state?.exerciseStats, name);
  // Bodyweight, assisted, banded and conditioning lifts are not e1RM
  // candidates. `computeExercisePRs` refuses to derive one, but a rescued
  // pre-catalogue field can still carry a number; it must not become "Best
  // estimated 1RM" on a lift whose load is not a bar.
  const allTimeE1rm = isE1rmExercise(name)
    ? Math.max(Number(stat?.allTimeMax) || 0, Number(stat?.legacyMax) || 0)
    : 0;
  const displayE1rm = Math.round(fromCanonicalWeight(allTimeE1rm, unit) || 0);
  const hasSetHistory = Boolean(progress.hasData && progress.latest);

  const setBestE1rm = hasSetHistory && progress.best
    ? Math.round(Number(progress.best.e1rm) || 0)
    : 0;
  // A rescued pre-catalogue maximum can outrank the best set still stored. It
  // is only comparable with a rep shape; a hold/carry keeps its own best.
  const legacyWins = displayE1rm > 0 && (!hasSetHistory
    || (progress.shape === 'reps' && displayE1rm > setBestE1rm));

  /** @type {LibraryDetailBest|null} */
  let best = null;
  if (legacyWins) {
    best = {
      text: `${displayE1rm}${unit}`,
      kind: 'e1rm',
      legacy: true,
      dateLabel: '',
      e1rm: displayE1rm,
    };
  } else if (hasSetHistory) {
    best = {
      text: progress.bestText,
      kind: /** @type {'reps'|'time'|'distance'} */ (progress.shape),
      legacy: false,
      dateLabel: progress.best?.dateLabel || '',
      e1rm: setBestE1rm,
    };
  }

  const last = hasSetHistory
    ? {
      text: progress.latest.top?.text || '',
      dateLabel: progress.latest.dateLabel || '',
      sets: Number(progress.latest.sets) || 0,
    }
    : null;

  const equipmentLabels = item
    ? item.equipment.map((equipment) => equipmentLabel(equipment)).filter(Boolean)
    : customProfile.equipment.map((equipment) => equipmentLabel(equipment)).filter(Boolean);
  const muscleGroupLabels = item
    ? primaryMuscleGroups(item)
      .map((group) => MUSCLE_GROUPS[group]?.label)
      .filter(Boolean)
    : [];
  const anatomy = exerciseMuscleBreakdown(item || (custom ? { muscles: customProfile.muscles } : null));
  const anatomySummary = exerciseAnatomySummary(item || (custom ? { muscles: customProfile.muscles } : null));
  const characteristics = buildCharacteristics(state, name, item, customProfile);
  const technique = getExerciseTechnique(name);
  const available = readAvailableEquipment(state);
  const favouriteMap = state?.settings?.favouriteExercises;
  const favourites = favouriteMap && typeof favouriteMap === 'object' ? Object.keys(favouriteMap) : [];
  const familiarity = recentlyPerformedExercises(state, 200);
  let alternatives = [];
  try {
    alternatives = getAlternativeSuggestions(name, { available, favourites, familiarity, limit: 15 });
  } catch {
    alternatives = [];
  }
  const performance = buildPerformanceModel(state, name, unit, progress, options);

  return {
    name,
    item,
    custom,
    customProfile: custom ? customProfile : null,
    reviewed: technique.coverage === 'complete',
    categoryLabel: item ? (EXERCISE_CATEGORY_LABELS[item.category] || humanise(item.category)) : '',
    movementLabel: characteristics.movementLabel,
    equipmentLabels,
    muscleGroupLabels,
    unit,
    hasHistory: Boolean(best || last),
    hasSetHistory,
    canOpenProgress: hasSetHistory,
    best,
    last,
    sessions: hasSetHistory ? Number(progress.totals.sessions) || 0 : 0,
    anatomy,
    anatomySummary,
    characteristics,
    technique,
    alternatives,
    performance,
    prefs: buildPrefsModel(state, name, unit),
    favourite: favourites.length ? favourites.includes(item?.id || name) || favourites.includes(name) : false,
  };
}
