// @ts-check
// Share Studio consumes the factual recap; preferences alter presentation only.
import { displayWeightString, fromCanonicalWeight } from '../metrics/weight-unit.js';
import { formatDistance, formatDuration, setConventionLabels, setModeOf, SET_MODE } from '../set-utils.js';
import { calculateSet, hasSetCalculation } from '../workout/set-calculator.js';
import { resolvedLoadMode } from '../workout/load-mode.js';
import { formatRunDistance, formatRunPace } from '../workout/run-units.js';
import { normalizeShareStudioPrefs } from './studio-prefs.js';
import { workoutShareCaption } from './share-caption.js';

/** A recorded row, not today's exercise defaults. @param {any} set */
export function shareSetSnapshot(set) {
  const side = (value) => value && typeof value === 'object' ? {
    c: value.c, w: value.w, r: value.r, sec: value.sec, dist: value.dist,
  } : null;
  return {
    c: set.c, w: set.w, r: set.r, sec: set.sec, dist: set.dist,
    mode: setModeOf(set), type: set.type, basis: set.basis, bw: set.bw,
    loadMode: set.loadMode, band: set.band, assistKg: set.assistKg,
    ...(hasSetCalculation(set) ? { calcVersion: set.calcVersion, calc: { ...set.calc } } : {}),
    ...(set.sides ? { sides: { left: side(set.sides.left), right: side(set.sides.right) } } : {}),
  };
}

function recordedLoadMode(set, name) {
  return hasSetCalculation(set) ? set.calc.loadMode : resolvedLoadMode(set, name);
}

/** @param {any} set @param {string} unit @param {string} distanceUnit @param {string} name */
function formatSingleSet(set, unit, distanceUnit, name, independent = false) {
  const shape = setModeOf(set);
  const convention = setConventionLabels(set, unit);
  const mode = recordedLoadMode(set, name);
  const weight = Number.parseFloat(set.w);
  const amount = weight > 0 ? `${displayWeightString(weight, unit)} ${unit}` : '';
  let load = '';
  if (mode === 'assisted') {
    // Assistance is a measured subtraction, never added external tonnage.
    // Older rows stored only effective body mass, so fall back to the mode word.
    const assist = Number.parseFloat(set.assistKg);
    load = Number.isFinite(assist) && assist > 0
      ? `Assist ${displayWeightString(assist, unit)} ${unit}`
      : 'Assisted';
  } else if (mode === 'banded') {
    load = amount ? `${amount} band` : 'Band';
  } else if (mode === 'weighted' && amount) {
    const suffix = convention?.weightSuffix ?? (set.basis === 'each' ? ' each' : '');
    const addedBodyweight = set.calc?.loadClass && set.calc.loadClass !== 'external-load';
    load = `${addedBodyweight ? 'BW + ' : ''}${amount}${suffix}`;
  }
  let value;
  if (shape === SET_MODE.TIME) value = `${formatDuration(set.sec)}${Number(set.sec) < 60 ? ' s' : ''}`;
  else if (shape === SET_MODE.DISTANCE) value = distanceUnit === 'mi'
    ? `${formatDistance(Number(set.dist) / 0.3048)} ft`
    : `${formatDistance(set.dist)} m`;
  else {
    const reps = Number.parseInt(set.r, 10);
    const suffix = independent ? '' : convention?.repsSuffix || '';
    value = load ? `${reps}${suffix}` : `${reps} ${reps === 1 ? 'rep' : 'reps'}${suffix}`;
  }
  return load ? `${load} × ${value}` : value;
}

/** @param {any} set @param {string} unit */
export function formatShareSet(set, unit = 'kg', distanceUnit = 'km', name = '') {
  // One display unit spelling everywhere: `lb` beside a converted number.
  unit = unit === 'lbs' || unit === 'lb' ? 'lb' : 'kg';
  const result = calculateSet(set);
  if ('sides' in result && result.sides) {
    return ['left', 'right'].filter(key => result.sides[key]?.completed).map(key => {
      const row = { ...set, ...set.sides[key], sides: undefined };
      return `${key === 'left' ? 'L' : 'R'} ${formatSingleSet(row, unit, distanceUnit, name, true)}`;
    }).join(' · ');
  }
  const side = set.calc?.side === 'left' ? 'L ' : set.calc?.side === 'right' ? 'R ' : '';
  return side + formatSingleSet(set, unit, distanceUnit, name);
}

/** A best set is comparable only within its recorded shape and loading class. */
function rankedSet(set, name) {
  const fact = calculateSet(set);
  const mode = recordedLoadMode(set, name);
  const sides = 'sides' in fact ? fact.sides : null;
  const performed = sides ? Object.values(sides).filter(side => side.completed) : [];
  const weight = 'externalLoadKgPerRep' in fact ? fact.externalLoadKgPerRep
    : fact.totalReps > 0 ? fact.volumeKg / fact.totalReps : Number.parseFloat(set.w) || 0;
  let rank;
  if (fact.shape === SET_MODE.TIME) rank = [performed.length ? Math.min(...performed.map(side => side.seconds)) : Number(set.sec), weight];
  else if (fact.shape === SET_MODE.DISTANCE) rank = [performed.length ? Math.min(...performed.map(side => side.distanceM)) : Number(set.dist), weight];
  else if (sides) rank = [fact.volumeKg, fact.totalReps];
  else if (mode === 'assisted' || mode === 'bodyweight') rank = [fact.totalReps, 0];
  else rank = [mode === 'banded' ? Number.parseFloat(set.w) || 0 : weight, fact.totalReps];
  return { set, key: [fact.shape, mode, sides ? 'independent' : '', fact.partial ? 'partial' : ''].join('/'), rank };
}

function liftRow(lift, unit, distanceUnit) {
  const rows = Array.isArray(lift.setList) ? lift.setList : [];
  const format = (set) => formatShareSet(set, unit, distanceUnit, lift.name);
  const bestByKind = new Map();
  const candidates = rows.some(row => row.working) ? rows.filter(row => row.working) : rows;
  for (const row of candidates) {
    const candidate = rankedSet(row.shareSet || row, lift.name);
    const best = bestByKind.get(candidate.key);
    if (!best || candidate.rank[0] > best.rank[0]
      || (candidate.rank[0] === best.rank[0] && candidate.rank[1] > best.rank[1])) {
      bestByKind.set(candidate.key, candidate);
    }
  }
  let details = [...bestByKind.values()].map(({ set }) => format(set)).filter(Boolean);
  if (!details.length && lift.topShape) details = [format({
    mode: lift.topShape.mode, w: lift.topShape.weight, sec: lift.topShape.value, dist: lift.topShape.value,
  })];
  else if (!details.length && lift.topSet) details = [format(lift.topSet)];
  return {
    name: String(lift.name || ''), count: Math.max(0, Number(lift.sets) || 0), details,
    volume: Number(lift.volume) || 0,
    sets: rows.map((row, i) => {
      const source = row.shareSet || row;
      // A partial row is detectable from the frozen calculation even when the
      // recap row predates an explicit `partial` flag.
      const partial = row.partial === true || calculateSet(source).partial === true;
      return {
        label: row.warmup ? 'Warm-up' : partial ? `Set ${row.index ?? i + 1} · partial` : `Set ${row.index ?? i + 1}`,
        detail: format(source),
      };
    }),
    pr: lift.pr === true,
  };
}

/** @param {any} recap @param {unknown} rawPrefs @param {{title?: string}} [options] */
export function buildShareStudioModel(recap, rawPrefs, { title } = {}) {
  if (!recap || recap.empty) return null;
  const prefs = normalizeShareStudioPrefs(rawPrefs);
  const content = prefs.content;
  const unit = recap.weightUnit === 'lbs' ? 'lb' : 'kg';
  const metrics = [];
  if (content.volume && recap.tonnage > 0) metrics.push({ label: 'Volume', value: `${Math.round(fromCanonicalWeight(recap.tonnage, unit) || 0).toLocaleString('en-US')} ${unit}` });
  if (content.sets && recap.workingSets > 0) metrics.push({ label: 'Sets', value: String(recap.workingSets) });
  if (content.duration && recap.duration) metrics.push({ label: recap.run ? 'Strength time' : 'Time', value: String(recap.duration) });
  if (content.duration && recap.run?.time) metrics.push({ label: recap.duration ? 'Run time' : 'Time', value: String(recap.run.time) });
  if (recap.run?.distKm > 0) metrics.push({ label: 'Distance', value: formatRunDistance(recap.run.distKm, recap.distanceUnit) });
  if (recap.run?.pace) metrics.push({ label: 'Pace', value: formatRunPace(recap.run.pace, recap.distanceUnit) });
  // Hybrid sessions may have separate, genuine HR readings. Do not average them.
  if (content.heartRate && Number(recap.gymHR) > 0) metrics.push({ label: 'Strength avg HR', value: `${recap.gymHR} bpm` });
  if (content.heartRate && Number(recap.run?.avgHR) > 0) metrics.push({ label: 'Run avg HR', value: `${recap.run.avgHR} bpm` });
  if (content.streak && Number(recap.streak) > 0) metrics.push({ label: 'Streak', value: `${recap.streak} days` });
  const lifts = (Array.isArray(recap.lifts) ? recap.lifts : []).map(lift => liftRow(lift, unit, recap.distanceUnit));
  const prNames = content.prs ? lifts.filter(lift => lift.pr).map(lift => lift.name) : [];
  const selected = prefs.exerciseMode === 'top'
    ? [...lifts].sort((a, b) => b.volume - a.volume || b.count - a.count).slice(0, prefs.exerciseLimit)
    : lifts;
  const displayTitle = content.title ? String(title || recap.title || 'Workout') : '';
  const summary = {
    title: displayTitle, dateISO: content.date ? recap.dateISO || null : null,
    stats: metrics, lifts: content.exercises ? selected.map(lift => ({ ...lift, pr: content.prs && lift.pr })) : [],
    exerciseMode: prefs.exerciseMode, omittedLifts: content.exercises ? lifts.length - selected.length : 0,
    prNames, muscleMap: content.muscleMap && recap.muscleMap?.hasData ? recap.muscleMap : null,
    logo: content.logo, caption: '',
  };
  // The text sent with an export respects the same privacy choices as its image.
  summary.caption = workoutShareCaption({ title: summary.title || 'Workout', stats: summary.stats, prNames: summary.prNames, brand: content.logo });
  return summary;
}
