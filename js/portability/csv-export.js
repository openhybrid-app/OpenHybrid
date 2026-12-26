// @ts-check
// Complete, deterministic training-history CSV. Exact state keys are retained,
// including archived activation weeks, and every value is RFC 4180 escaped.

import { runSessionsForDay } from '../state/run-sessions.js';
import { normalizeWeighIns } from '../metrics/bodyweight.js';
import { MEASUREMENT_SITES, LEGACY_MEASUREMENT_SITES, normalizeMeasurements } from '../metrics/measurements.js';

// A cell that starts with one of these is a live formula in Excel/Sheets once the
// quotes are stripped by the parser. Text can arrive from an imported CSV, so the
// export must neutralise it. A genuine number (-5) is left alone.
const FORMULA_LEAD = /^[=+\-@\t\r]/;
const NUMERIC = /^-?\d+(\.\d+)?$/;

export function csvCell(value) {
  const text = value == null ? '' : String(value);
  const guarded = FORMULA_LEAD.test(text) && !NUMERIC.test(text) ? `'${text}` : text;
  return `"${guarded.replace(/"/g, '""')}"`;
}

function row(values) {
  return values.map(csvCell).join(',') + '\r\n';
}

function earliestDate(week) {
  const dates = Object.values(week?.dates || {}).filter((value) => typeof value === 'string').sort();
  return dates[0] || '9999-99-99';
}

function weekEntries(state) {
  return Object.entries(state?.weeks || {})
    .filter(([, week]) => week && typeof week === 'object' && !Array.isArray(week))
    .sort(([aKey, a], [bKey, b]) => earliestDate(a).localeCompare(earliestDate(b)) || aKey.localeCompare(bKey));
}

// ST6: weight columns are CANONICAL KILOGRAMS and say so in the header, so a
// re-import into an app set to the other unit cannot be silently rescaled.
// Additive WLC-13 convention/side columns (appended to the lift block so all
// pre-v2 columns keep their exact positions for existing spreadsheets/importers).
export const CSV_CONVENTION_HEADER = Object.freeze([
  'LoadMode', 'LoadClass', 'ImplementsPerRep', 'WeightEntry', 'RepEntry', 'Laterality',
  'SideStructure', 'SideLogging', 'SideUnit', 'AssistKg', 'Band', 'Tempo', 'SetupId',
  'CalcVersion', 'CalcSnapshot', 'SetLoadModel', 'TargetRirMin', 'TargetRirMax',
  'LeftWeightKg', 'LeftReps', 'LeftSec', 'LeftDist', 'LeftCompleted', 'LeftRIR', 'LeftRPE', 'LeftFailure',
  'RightWeightKg', 'RightReps', 'RightSec', 'RightDist', 'RightCompleted', 'RightRIR', 'RightRPE', 'RightFailure',
]);

// Additive 0.41.0 canonical structured-set columns (appended at the very end
// so every pre-0.41 column keeps its exact index for existing spreadsheets).
export const CSV_STRUCTURED_HEADER = Object.freeze([
  'BlockId', 'SetId', 'SetClass', 'TargetReps', 'TargetLoadKg', 'TargetRestSec',
  'TargetTempo', 'PerformedSetId', 'Segments', 'TargetSegments', 'SetProgressionRole',
]);
const HEADER = [
  'WeekKey', 'ActivationId', 'ProgramId', 'Day', 'Date', 'Exercise', 'Set',
  'WeightKg', 'Reps', 'Completed', 'SetMode', 'HoldSec', 'CarryDist', 'SetType',
  'RIR', 'SetNote', 'SetBasis', 'Failed',
  ...CSV_CONVENTION_HEADER,
  'RunSessionId', 'RunDist', 'RunTime', 'RunRPE',
  'AvgHR', 'MaxHR', 'ElevGain', 'Calories', 'BodyWeightKg', 'GymRPE', 'Notes',
  ...CSV_STRUCTURED_HEADER,
];

function boolCell(value) { return value === true ? 'true' : ''; }
function jsonCell(value) {
  if (!value || typeof value !== 'object') return '';
  try { return JSON.stringify(value); } catch { return ''; }
}
function sideCells(side) {
  if (!side || typeof side !== 'object') return Array(8).fill('');
  return [
    side.w ?? '', side.r ?? '', side.sec ?? '', side.dist ?? '',
    boolCell(side.c === true || side.c === 'true' || side.c === 1 || side.c === 'on'),
    side.rir ?? (side.rpe != null ? 10 - Number(side.rpe) : ''),
    side.rpe ?? (side.rir != null ? 10 - Number(side.rir) : ''),
    boolCell(side.failure === true),
  ];
}
function conventionCells(set) {
  const calc = set?.calc && typeof set.calc === 'object' ? set.calc : null;
  const sides = set?.sides && typeof set.sides === 'object' ? set.sides : {};
  // sideCells returns 8 cells; pad explicitly to the documented 8 side columns
  return [
    calc?.loadMode ?? set?.loadMode ?? '',
    calc?.loadClass ?? '',
    calc?.implementsMovedPerRep ?? '',
    calc?.weightEntry ?? '',
    calc?.repEntry ?? '',
    calc?.laterality ?? '',
    calc?.sideStructure ?? '',
    calc?.sideLogging ?? '',
    calc?.sideUnit ?? '',
    set?.assistKg ?? '',
    set?.band ?? '',
    set?.tempo ?? '',
    set?.setupId ?? '',
    set?.calcVersion ?? '',
    jsonCell(calc),
    jsonCell(set?.loadModel),
    set?.targetRirMin ?? '',
    set?.targetRirMax ?? '',
    ...sideCells(sides.left),
    ...sideCells(sides.right),
  ];
}
// A set has a shape (reps / time / distance), an optional type (warm-up, drop,
// failure), per-set effort and a note. Exporting only weight x reps silently
// dropped every hold, carry, set type and RIR — the exact data a strength
// athlete cannot reconstruct. The file is still not a backup (JSON is).
// The `Notes` column is the WORKOUT note (`week.notes[day]`) — part of the
// session record and deliberately exported with it. Private scopes are not
// training history and never reach this file: routine notes, exercise-pinned
// notes and reference links all live outside `weeks`.


function structuredCells(set) {
  return [
    set?.blockId ?? '',
    set?.setId ?? '',
    set?.class ?? '',
    jsonCell(set?.targetReps),
    set?.targetLoadKg ?? '',
    set?.targetRestSec ?? '',
    set?.targetTempo ?? set?.tempo ?? '',
    set?.performedSetId ?? '',
    jsonCell(Array.isArray(set?.segments) ? set.segments : null),
    jsonCell(Array.isArray(set?.targetSegments) ? set.targetSegments : null),
    set?.progressionRole ?? '',
  ];
}

function runValues(run) {
  return [
    run?.sessionId, run?.dist, run?.time, run?.rpe, run?.avgHR, run?.maxHR,
    run?.elev, run?.cals,
  ];
}

/** @param {any} state */
export function buildBodyweightCsv(state) {
  let csv = row(['Date', 'WeightKg']);
  for (const entry of normalizeWeighIns(state?.bodyWeightLog)) {
    csv += row([entry.date, entry.weight]);
  }
  return csv;
}

/**
 * Body measurements and an entered body-fat percentage, canonical centimetres,
 * one row per date. The 14 bilateral labels come first, then the historical
 * single `Arm`/`Thigh` columns so an old reading survives the round trip.
 * Blank sites are empty cells rather than zeros.
 * @param {any} state
 */
export function buildMeasurementsCsv(state) {
  const sites = [
    ...MEASUREMENT_SITES.map((site) => ({ key: site.key, label: site.label })),
    ...LEGACY_MEASUREMENT_SITES.map((site) => ({ key: site.key, label: site.csvLabel })),
  ];
  let csv = row(['Date', ...sites.map((site) => `${site.label} (cm)`), 'Body fat (%)']);
  for (const entry of normalizeMeasurements(state?.bodyMeasurements)) {
    csv += row([entry.date, ...sites.map((site) => entry[site.key] ?? ''), entry.bodyFat ?? '']);
  }
  return csv;
}

/** @param {any} state @param {string[]} days */
export function buildTrainingCsv(state, days) {
  let csv = row(HEADER);
  for (const [weekKey, week] of weekEntries(state)) {
    for (const day of days) {
      const prefix = [weekKey, week.activationId, week.programId, day, week.dates?.[day]];
      const suffix = [week.bodyWeight?.[day], week.gymRpe?.[day], week.notes?.[day]];
      const runs = runSessionsForDay(week, day);
      const lifts = week.lifts?.[day] && typeof week.lifts[day] === 'object' && !Array.isArray(week.lifts[day])
        ? week.lifts[day]
        : {};
      const liftRows = [];
      for (const [lift, sets] of Object.entries(lifts)) {
        if (!Array.isArray(sets)) continue;
        sets.forEach((set, index) => {
          const mode = set?.mode === 'time' || set?.mode === 'distance' ? set.mode : '';
          liftRows.push([
            lift, index + 1, set?.w, set?.r, set?.c,
            mode, set?.sec ?? '', set?.dist ?? '',
            set?.type || '', set?.rir ?? '', set?.note || '', set?.basis || '',
            set?.failure === true ? 'true' : '',
            ...conventionCells(set),
          ]);
          liftRows[liftRows.length - 1].structured = structuredCells(set);
        });
      }

      const rowCount = Math.max(liftRows.length, runs.length,
        suffix.some((value) => value !== '' && value != null) ? 1 : 0);
      for (let index = 0; index < rowCount; index++) {
        const liftRow = liftRows[index] || null;
        const lift = liftRow || Array(13 + CSV_CONVENTION_HEADER.length).fill('');
        const structured = liftRow?.structured || Array(CSV_STRUCTURED_HEADER.length).fill('');
        const run = runs[index] ? runValues(runs[index]) : Array(8).fill('');
        csv += row([...prefix, ...lift, ...run, ...(index === 0 ? suffix : ['', '', '']), ...structured]);
      }
    }
  }
  return csv;
}
