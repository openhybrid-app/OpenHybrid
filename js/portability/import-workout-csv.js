// @ts-check
// =============================================================================
// WORKOUT CSV IMPORT — clean-room reader for the public OpenGym/Strong/Hevy
// export shape. One row per set; no code or exercise media from OpenGym is
// copied. Strength sets become archived openHybrid sessions; cardio rows are counted
// and skipped in this first pass.
// =============================================================================

import { upsertRunSession } from '../state/run-sessions.js';
import { validCalculationSnapshot, validLoadModelFields } from '../workout/set-conventions.js';
import { isSetupId } from '../workout/setup-id.js';
import { stampCompletedSet } from '../exercises/load-model.js';

export const CSV_IMPORT_LIMITS = {
  maxBytes: 20 * 1024 * 1024,
  maxRows: 50000,
};

/**
 * Decode a picked CSV file without assuming UTF-8. Excel on Windows still
 * writes UTF-16LE with a BOM, and treating those bytes as UTF-8 turns every
 * header into mojibake, which looks exactly like "the import did nothing".
 * @param {ArrayBuffer|Uint8Array} buffer
 */
export function decodeCsvBytes(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }
  if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  return new TextDecoder('utf-8').decode(bytes);
}

/** The delimiter used by the header line, ignoring separators inside quotes. */
function delimiterFor(input) {
  const line = input.split(/\r?\n/).find((candidate) => candidate.trim()) || '';
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (const char of line) {
    if (char === '"') { quoted = !quoted; continue; }
    if (!quoted && char in counts) counts[char]++;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] > 0 ? best[0] : ',';
}

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/**
 * RFC 4180 CSV parser: quotes, doubled quotes, CRLF, a UTF-8 BOM, and comma,
 * semicolon or tab delimiters. Semicolon matters because Excel in European
 * locales rewrites CSV exports that way.
 */
export function parseCsv(text, delimiter = null) {
  const input = String(text || '').replace(/^\uFEFF/, '');
  const separator = delimiter || delimiterFor(input);
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"') {
        if (input[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') { quoted = true; continue; }
    if (ch === separator) { row.push(field); field = ''; continue; }
    if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; continue; }
    if (ch === '\r') continue;
    field += ch;
  }
  if (quoted) throw new Error('Unclosed quoted field');
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((cell) => String(cell).trim() !== ''));
}

const normalizeHeader = (h) => String(h || '')
  .trim()
  .toLowerCase()
  .replace(/^\ufeff/, '')
  .replace(/[^a-z0-9]+/g, '_')
  .replace(/^_+|_+$/g, '');

const ALIASES = {
  date: ['date', 'workout_date', 'day', 'start_date'],
  start: ['start_time', 'start', 'time', 'workout_datetime', 'datetime'],
  end: ['end_time', 'end'],
  workout: ['workout', 'workout_name', 'title', 'routine'],
  note: ['workout_note', 'workout_notes', 'description', 'notes'],
  exercise: ['exercise', 'exercise_name', 'exercise_title', 'name'],
  set: ['set', 'set_index', 'set_order'],
  setType: ['set_type', 'type', 'phase'],
  weightKg: ['weight_kg', 'weightkg', 'kg'],
  weightLb: ['weight_lb', 'weight_lbs', 'weightlb', 'weightlbs', 'lb', 'lbs'],
  weight: ['weight', 'load'],
  unit: ['unit', 'weight_unit'],
  reps: ['reps', 'repetitions', 'rep'],
  rpe: ['rpe'],
  rir: ['rir'],
  distance: ['distance_km', 'distance', 'km'],
  seconds: ['seconds', 'duration_seconds', 'time_seconds', 'duration_sec', 'duration'],
  side: ['side'],
  setNote: ['setnote', 'note', 'set_note', 'exercise_notes'],
  basis: ['setbasis', 'set_basis', 'basis'],
  loadMode: ['loadmode', 'load_mode'],
  loadClass: ['loadclass', 'load_class'],
  implementsPerRep: ['implementsperrep', 'implements_per_rep', 'implementsmovedperrep'],
  weightEntry: ['weightentry', 'weight_entry'],
  repEntry: ['repentry', 'rep_entry'],
  laterality: ['laterality'],
  sideStructure: ['sidestructure', 'side_structure'],
  sideLogging: ['sidelogging', 'side_logging'],
  sideUnit: ['sideunit', 'side_unit'],
  assistKg: ['assistkg', 'assist_kg'],
  band: ['band'],
  tempo: ['tempo'],
  setupId: ['setupid', 'setup_id'],
  calcVersion: ['calcversion', 'calc_version'],
  calcSnapshot: ['calcsnapshot', 'calc_snapshot'],
  setLoadModel: ['setloadmodel', 'set_load_model'],
  targetRirMin: ['targetrirmin', 'target_rir_min'],
  targetRirMax: ['targetrirmax', 'target_rir_max'],
  leftWeightKg: ['leftweightkg', 'left_weight_kg', 'left_weight'],
  leftReps: ['leftreps', 'left_reps'],
  leftSec: ['leftsec', 'left_sec'],
  leftDist: ['leftdist', 'left_dist'],
  leftCompleted: ['leftcompleted', 'left_completed'],
  leftRir: ['leftrir', 'left_rir'],
  leftRpe: ['leftrpe', 'left_rpe'],
  leftFailure: ['leftfailure', 'left_failure'],
  rightWeightKg: ['rightweightkg', 'right_weight_kg', 'right_weight'],
  rightReps: ['rightreps', 'right_reps'],
  rightSec: ['rightsec', 'right_sec'],
  rightDist: ['rightdist', 'right_dist'],
  rightCompleted: ['rightcompleted', 'right_completed'],
  rightRir: ['rightrir', 'right_rir'],
  rightRpe: ['rightrpe', 'right_rpe'],
  rightFailure: ['rightfailure', 'right_failure'],
};

function columnIndex(headers, aliases) {
  for (const alias of aliases) {
    const i = headers.indexOf(alias);
    if (i >= 0) return i;
  }
  return -1;
}

const CONVENTION_COLUMN_KEYS = [
  'basis', 'loadMode', 'loadClass', 'implementsPerRep', 'weightEntry', 'repEntry',
  'laterality', 'sideStructure', 'sideLogging', 'sideUnit', 'assistKg', 'band', 'tempo',
  'setupId', 'calcVersion', 'calcSnapshot', 'setLoadModel', 'targetRirMin', 'targetRirMax',
  'leftWeightKg', 'leftReps', 'leftSec', 'leftDist', 'leftCompleted', 'leftRir', 'leftRpe', 'leftFailure',
  'rightWeightKg', 'rightReps', 'rightSec', 'rightDist', 'rightCompleted', 'rightRir', 'rightRpe', 'rightFailure',
];

function columnsFor(headers) {
  const base = {
    date: columnIndex(headers, ALIASES.date),
    start: columnIndex(headers, ALIASES.start),
    end: columnIndex(headers, ALIASES.end),
    workout: columnIndex(headers, ALIASES.workout),
    note: columnIndex(headers, ALIASES.note),
    exercise: columnIndex(headers, ALIASES.exercise),
    set: columnIndex(headers, ALIASES.set),
    setType: columnIndex(headers, ALIASES.setType),
    weightKg: columnIndex(headers, ALIASES.weightKg),
    weightLb: columnIndex(headers, ALIASES.weightLb),
    weight: columnIndex(headers, ALIASES.weight),
    unit: columnIndex(headers, ALIASES.unit),
    reps: columnIndex(headers, ALIASES.reps),
    rpe: columnIndex(headers, ALIASES.rpe),
    rir: columnIndex(headers, ALIASES.rir),
    distance: columnIndex(headers, ALIASES.distance),
    seconds: columnIndex(headers, ALIASES.seconds),
    side: columnIndex(headers, ALIASES.side),
    setNote: columnIndex(headers, ALIASES.setNote),
  };
  for (const key of CONVENTION_COLUMN_KEYS) base[key] = columnIndex(headers, ALIASES[key] || [key]);
  return base;
}

const cell = (row, index) => (index >= 0 && index < row.length ? String(row[index] || '').trim() : '');
const number = (value) => {
  const n = Number.parseFloat(String(value || '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const round2 = (n) => Math.round(n * 100) / 100;
const boolCell = (value) => /^(?:true|1|yes|on)$/i.test(String(value ?? '').trim());
const jsonObject = (value) => {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch { return null; }
};
const isWarmup = (value) => /warm|aufw|échauff/i.test(String(value || ''));
// Exported cardio sets have no reps, so the exercise name is the honest signal
// that a timed row is a run/row/bike rather than an isometric hold or carry.
const CARDIO_NAME = /(?:\b(?:run|jog|walk|hike|treadmill|bike|cycle|cycling|row|rower|elliptical|swim|stair|ski|sprint|interval|cardio|jump)\b)/i;
// A carry is timed/distance work, not a run, even when its name contains
// "walk" (farmer walk) or its distance is recorded without a load.
const CARRY_NAME = /\b(?:carry|farmer|suitcase|yoke|sled|push|pull|drag)\b/i;
const setType = (value) => {
  const v = String(value || '').toLowerCase();
  if (isWarmup(v)) return 'W';
  if (v.includes('drop')) return 'D';
  if (v.includes('fail') || v.includes('amrap')) return 'F';
  return '';
};

/** `YYYY-MM-DD` from a date or a date-time cell. */
function dateOf(value) {
  const m = String(value || '').match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (y < 1970 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Local timestamp for a date, or a date-time string. Null when unusable. */
function timeOf(value, date) {
  const text = String(value || '').trim();
  if (!text) return date ? new Date(`${date}T12:00:00`).getTime() : null;
  const direct = Date.parse(text);
  if (Number.isFinite(direct)) return direct;
  const m = text.match(/(\d{1,2}):(\d{2})/);
  if (!m || !date) return date ? new Date(`${date}T12:00:00`).getTime() : null;
  const h = Number(m[1]), min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return new Date(`${date}T${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:00`).getTime();
}

function weekdayForDate(date) {
  const [y, m, d] = String(date).split('-').map(Number);
  return DAYS[new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()];
}

function durationText(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Parse workout rows into sessions. Returns the raw exercise names and sets;
 * `applyWorkoutCsvImport` maps them into openHybrid state.
 *
 * @param {string} text
 * @param {{ unit?: 'kg'|'lbs' }} [opts]
 */
export function parseWorkoutCsv(text, opts = {}) {
  const targetUnit = opts.unit === 'lbs' ? 'lbs' : 'kg';
  if (typeof text !== 'string') throw new Error('The file is not text.');
  if (text.length > CSV_IMPORT_LIMITS.maxBytes) throw new Error('The CSV file is too large.');
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error('The CSV has no workout rows.');
  if (rows.length > CSV_IMPORT_LIMITS.maxRows + 1) throw new Error('The CSV has too many rows.');

  const headers = rows[0].map(normalizeHeader);
  const columns = columnsFor(headers);
  if (columns.exercise < 0) {
    throw new Error('The CSV has no exercise column.');
  }
  if (columns.reps < 0 && columns.seconds < 0 && columns.distance < 0) {
    throw new Error('The CSV has no reps or duration column.');
  }

  const sessions = new Map();
  let skippedCardio = 0;
  let skippedInvalid = 0;
  let skippedUnsupported = 0;
  let totalSets = 0;
  let cardioRows = 0;

  for (const row of rows.slice(1)) {
    const exercise = cell(row, columns.exercise);
    if (!exercise) { skippedInvalid++; continue; }
    const date = dateOf(cell(row, columns.date)) || dateOf(cell(row, columns.start));
    if (!date) { skippedInvalid++; continue; }

    const start = timeOf(cell(row, columns.start), date);
    const end = timeOf(cell(row, columns.end), date);
    const workout = cell(row, columns.workout) || 'Imported Workout';
    const note = cell(row, columns.note);
    const reps = number(cell(row, columns.reps));
    const distance = number(cell(row, columns.distance));
    const seconds = number(cell(row, columns.seconds));
    const rawWeight = columns.weightKg >= 0 ? number(cell(row, columns.weightKg))
      : columns.weightLb >= 0 ? number(cell(row, columns.weightLb))
      : columns.weight >= 0 ? number(cell(row, columns.weight))
      : null;
    const rowUnit = columns.weightKg >= 0 ? 'kg'
      : columns.weightLb >= 0 ? 'lb'
      : (cell(row, columns.unit) || targetUnit).toLowerCase();
    const unit = rowUnit === 'lb' || rowUnit === 'lbs' ? 'lbs' : 'kg';
    const convertWeight = (value) => {
      if (value == null || value <= 0) return null;
      return round2(unit !== targetUnit
        ? (targetUnit === 'kg' ? value * 0.45359237 : value / 0.45359237)
        : value);
    };
    const weightValue = convertWeight(rawWeight);
    const weight = weightValue;
    const applyConventionFields = (set) => {
      const basis = cell(row, columns.basis);
      if (['each', 'total', 'per-side'].includes(basis)) set.basis = basis;
      const loadMode = cell(row, columns.loadMode);
      if (['weighted', 'bodyweight', 'assisted', 'banded'].includes(loadMode)) set.loadMode = loadMode;
      const modelRaw = jsonObject(cell(row, columns.setLoadModel));
      if (modelRaw) {
        const clean = validLoadModelFields(modelRaw);
        if (Object.keys(clean).length) set.loadModel = { ...(set.loadModel || {}), ...clean };
      }
      const calcRaw = jsonObject(cell(row, columns.calcSnapshot));
      if (calcRaw && calcRaw.version === 2 && validCalculationSnapshot(calcRaw)) {
        set.calcVersion = 2;
        set.calc = { ...validLoadModelFields(calcRaw), version: 2, loadMode: calcRaw.loadMode };
      }
      const assist = number(cell(row, columns.assistKg));
      if (assist != null && assist >= 0 && assist <= 10000) set.assistKg = String(round2(assist));
      const band = cell(row, columns.band).toUpperCase();
      if (['L', 'M', 'H'].includes(band)) set.band = band;
      const tempo = cell(row, columns.tempo);
      if (/^\d-\d-\d$/.test(tempo)) set.tempo = tempo;
      const setupId = cell(row, columns.setupId);
      if (setupId && isSetupId(setupId)) set.setupId = setupId.trim();
      const setNote = cell(row, columns.setNote);
      if (setNote) set.note = setNote.slice(0, 140);
      const rirMin = number(cell(row, columns.targetRirMin));
      const rirMax = number(cell(row, columns.targetRirMax));
      if (rirMin != null && rirMin >= 0 && rirMin <= 4) set.targetRirMin = rirMin;
      if (rirMax != null && rirMax >= 0 && rirMax <= 4) set.targetRirMax = rirMax;
      const sides = readSideColumns();
      if (Object.keys(sides).length) {
        set.sides = sides;
        const current = set.loadModel && typeof set.loadModel === 'object' ? set.loadModel : {};
        const sideModel = { ...current, sideLogging: 'independent' };
        // A generic/bilateral entry that carries explicit L/R side columns is
        // interpreted as paired unilateral work so the frozen snapshot is valid.
        if (!sideModel.laterality || sideModel.laterality === 'bilateral') {
          sideModel.laterality = 'unilateral';
          sideModel.sideStructure = 'paired';
          sideModel.repEntry = sideModel.repEntry && sideModel.repEntry !== 'standard' ? sideModel.repEntry : 'per-side';
          sideModel.sideUnit = sideModel.sideUnit || 'side';
        }
        set.loadModel = sideModel;
        if (sides.left?.c && sides.right?.c) {
          set.c = true;
          set.r = '';
          set.w = '';
        } else if (!set.calc) set.c = false;
      }
      return set;
    };
    const readSideColumns = () => {
      const sides = {};
      for (const sideName of ['left', 'right']) {
        const prefix = sideName;
        const rawSideWeight = number(cell(row, columns[`${prefix}WeightKg`]));
        const sideWeight = convertWeight(rawSideWeight);
        const sideReps = number(cell(row, columns[`${prefix}Reps`]));
        const sideSec = number(cell(row, columns[`${prefix}Sec`]));
        const sideDist = number(cell(row, columns[`${prefix}Dist`]));
        const sideCompleted = boolCell(cell(row, columns[`${prefix}Completed`]));
        const sideRir = number(cell(row, columns[`${prefix}Rir`]));
        const sideRpe = number(cell(row, columns[`${prefix}Rpe`]));
        const sideFailure = boolCell(cell(row, columns[`${prefix}Failure`]));
        const hasSide = sideWeight != null || sideReps != null || sideSec != null || sideDist != null
          || sideCompleted || sideRir != null || sideRpe != null || sideFailure;
        if (!hasSide) continue;
        const side = {};
        if (sideWeight != null) side.w = String(sideWeight);
        if (sideReps != null) side.r = String(Math.round(sideReps));
        if (sideSec != null) side.sec = Math.round(sideSec);
        if (sideDist != null) side.dist = sideDist;
        if (sideCompleted) side.c = true;
        if (sideRir != null && sideRir >= 0 && sideRir <= 10) side.rir = sideRir;
        if (sideRpe != null && sideRpe >= 1 && sideRpe <= 10) side.rpe = sideRpe;
        if (sideFailure) side.failure = true;
        sides[sideName] = side;
      }
      return sides;
    };

    const timed = (distance || 0) > 0 || (seconds || 0) > 0;
    const looksCardio = CARDIO_NAME.test(exercise);
    const looksCarry = CARRY_NAME.test(exercise);
    const loaded = weight != null && weight > 0;
    const isCardio = !(reps > 0) && (looksCardio && !looksCarry
      ? timed
      : (!loaded && (distance || 0) > 0 && !looksCarry));
    const key = `${date}|${start || ''}|${workout}`;
    if (!sessions.has(key)) {
      sessions.set(key, {
        key,
        date,
        day: weekdayForDate(date),
        start: start || null,
        end: end || null,
        duration: end != null && start != null ? end - start : 0,
        name: workout,
        note,
        entries: new Map(),
        cardio: [],
        setCount: 0,
      });
    }
    const session = sessions.get(key);

    const sideRaw = columns.side >= 0 ? cell(row, columns.side).toLowerCase() : '';
    const sideKey = /^l(eft)?$/.test(sideRaw) ? 'left' : /^r(ight)?$/.test(sideRaw) ? 'right' : null;
    if (sideKey && !isCardio && reps > 0) {
      if (!session.entries.has(exercise)) session.entries.set(exercise, []);
      const list = session.entries.get(exercise);
      const pairKey = `${exercise}|${cell(row, columns.set)}`;
      let targetSet = list.find((candidate) => candidate._csvSideKey === pairKey && candidate.sides && !candidate.sides[sideKey]);
      if (!targetSet) {
        targetSet = { w: '', r: '', c: false, loadModel: { sideLogging: 'independent' }, sides: {}, _csvSideKey: pairKey };
        list.push(targetSet);
        session.setCount++;
      }
      const side = { r: String(Math.round(reps)), c: true };
      if (weight != null && weight > 0) side.w = String(weight);
      const sideRpe = number(cell(row, columns.rpe));
      const sideRir = number(cell(row, columns.rir));
      if (sideRpe != null && sideRpe >= 1 && sideRpe <= 10) side.rpe = sideRpe;
      if (sideRir != null && sideRir >= 0 && sideRir <= 10) side.rir = sideRir;
      const sideType = setType(cell(row, columns.setType));
      if (sideType) targetSet.type = sideType;
      targetSet.sides[sideKey] = side;
      if (targetSet.sides.left?.c && targetSet.sides.right?.c) targetSet.c = true;
      applyConventionFields(targetSet);
      totalSets++;
      continue;
    }

    if (!(reps > 0) && !isCardio) {
      // Compact L/R columns (openHybrid CSV v2 export): a row may carry both
      // sides with no top-level reps. Preserve it as an independent-side set
      // rather than dropping it as invalid or inventing top-level reps.
      const compactSides = readSideColumns();
      if (Object.keys(compactSides).length) {
        if (!session.entries.has(exercise)) session.entries.set(exercise, []);
        const sideSet = { w: '', r: '', c: false };
        const sideSetType = setType(cell(row, columns.setType));
        if (sideSetType) sideSet.type = sideSetType;
        const sideRpeTop = number(cell(row, columns.rpe));
        const sideRirTop = number(cell(row, columns.rir));
        if (sideRpeTop != null && sideRpeTop >= 1 && sideRpeTop <= 10) sideSet.rpe = sideRpeTop;
        if (sideRirTop != null && sideRirTop >= 0 && sideRirTop <= 10) sideSet.rir = sideRirTop;
        applyConventionFields(sideSet);
        session.entries.get(exercise).push(sideSet);
        session.setCount++;
        totalSets++;
        continue;
      }
      if (!timed) { skippedInvalid++; continue; }
      // A hold/carry is a real set. Store its own shape: distance carries never
      // become runs, and no rep count is invented for a plank.
      if (!session.entries.has(exercise)) session.entries.set(exercise, []);
      const holdSet = { w: weight != null && weight > 0 ? String(round2(weight)) : '', r: '', c: true };
      if ((distance || 0) > 0) {
        holdSet.mode = 'distance';
        holdSet.dist = Math.round((distance || 0) * 1000);
        if ((seconds || 0) > 0) holdSet.sec = Math.round(seconds);
      } else {
        holdSet.mode = 'time';
        holdSet.sec = Math.round(seconds || 0);
      }
      const holdType = setType(cell(row, columns.setType));
      if (holdType) holdSet.type = holdType;
      const holdRpe = number(cell(row, columns.rpe));
      const holdRir = number(cell(row, columns.rir));
      if (holdRpe != null && holdRpe >= 1 && holdRpe <= 10) holdSet.rpe = holdRpe;
      if (holdRir != null && holdRir >= 0 && holdRir <= 10) holdSet.rir = holdRir;
      applyConventionFields(holdSet);
      session.entries.get(exercise).push(holdSet);
      session.setCount++;
      totalSets++;
      continue;
    }

    // Cardio rows become run records in the archived week. openGym writes
    // treadmill/rower work as sets with distance_km and seconds and no reps;
    // skipping them made a history full of cardio look like a failed import.
    if (isCardio) {
      session.cardio.push({
        name: exercise,
        distanceKm: distance || 0,
        seconds: seconds || 0,
      });
      cardioRows++;
      continue;
    }

    if (!session.entries.has(exercise)) session.entries.set(exercise, []);
    const set = {
      w: weight != null && weight > 0 ? String(round2(weight)) : '',
      r: String(Math.round(reps)),
      c: true,
    };
    const type = setType(cell(row, columns.setType));
    if (type) set.type = type;
    const rpe = number(cell(row, columns.rpe));
    const rir = number(cell(row, columns.rir));
    if (rpe != null && rpe >= 1 && rpe <= 10) set.rpe = rpe;
    if (rir != null && rir >= 0 && rir <= 10) set.rir = rir;
    applyConventionFields(set);
    session.entries.get(exercise).push(set);
    session.setCount++;
    totalSets++;
  }

  const result = [];
  for (const session of sessions.values()) {
    if (!session.setCount && !session.cardio.length) continue;
    for (const list of session.entries.values()) {
      for (const set of list) {
        delete set._csvSideKey;
      }
    }
    result.push({
      ...session,
      entries: Object.fromEntries(session.entries),
    });
  }
  result.sort((a, b) => a.date.localeCompare(b.date) || (a.start || 0) - (b.start || 0));
  const mappedColumns = Object.entries(columns).filter(([, index]) => index >= 0).map(([key]) => key);
  return {
    sessions: result, skippedCardio, skippedInvalid, skippedUnsupported, totalSets, cardioRows,
    format: 'csv', targetUnit,
    detected: {
      columns: mappedColumns,
      includesConventions: columns.loadMode >= 0 || columns.calcSnapshot >= 0 || columns.setLoadModel >= 0,
      includesSides: columns.leftWeightKg >= 0 || columns.rightWeightKg >= 0 || columns.side >= 0,
      includesAssistBand: columns.assistKg >= 0 || columns.band >= 0,
      unitConversion: targetUnit === 'kg' ? 'kg' : 'lbs',
    },
  };
}


// Common display-name variants from external catalogues. These are names and
// training vocabulary, not copied exercise data; they let a re-imported openHybrid
// history land under the same catalogue entries instead of creating duplicates.
export const EXTERNAL_EXERCISE_ALIASES = {
  'Resistance Band Triceps Pushdown': 'Band Triceps Pushdown',
  'Barbell Standing Military Press': 'Barbell Overhead Press',
  'Dumbbell Incline Bench Press': 'Incline Dumbbell Press',
  'Barbell Deadlift': 'Conventional Deadlift',
  'Dumbbell Chest Supported Row': 'Chest-Supported Dumbbell Row',
  'Dumbbell Rear Delt Fly': 'Rear-Delt Fly',
  'Barbell Full Squat': 'Back Squat',
  'Barbell Romanian Deadlift': 'Romanian Deadlift',
  'Barbell Incline Bench Press': 'Incline Barbell Bench Press',
  'Dumbbell Lying Triceps Extension': 'Skull Crusher',
  'Dumbbell Seated Shoulder Press': 'Dumbbell Shoulder Press',
  'Dumbbell Incline Curl': 'Incline Dumbbell Curl',
  'Dumbbell One Arm Bent Over Row': 'One-Arm Dumbbell Row',
  'Dumbbell Single Arm Bent Over Row': 'One-Arm Dumbbell Row',
  'Barbell Close-Grip Bench Press': 'Close-Grip Bench Press',
  'Weighted Straight Bar Dip': 'Dip',
  'Dumbbell Biceps Curl': 'Dumbbell Curl',
  'Dumbbell Walking Lunge': 'Walking Lunge',
  'Ez Barbell Lying Triceps Extension': 'EZ-Bar Skull Crusher',
  'Ez Barbell Curl': 'EZ-Bar Curl',
  'Band Kneeling Lat Pulldown': 'Band Lat Pulldown',
  'Barbell Front Squat': 'Front Squat',
  'Dumbbell Rear Lunge': 'Reverse Lunge',
  'Barbell Pause Bench Press': 'Paused Barbell Bench Press',
  'Barbell Pause Deadlift': 'Paused Conventional Deadlift',
  'Dumbbell Half Kneeling Military Press': 'Dumbbell Shoulder Press',
  'Dumbbell Lying Floor Skullcrusher': 'Skull Crusher',
};

const aliasKey = (name) => String(name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const EXTERNAL_ALIAS_BY_KEY = new Map(
  Object.entries(EXTERNAL_EXERCISE_ALIASES).map(([from, to]) => [aliasKey(from), to]),
);

function externalCanonicalCandidate(name) {
  return EXTERNAL_ALIAS_BY_KEY.get(aliasKey(name)) || name;
}

function hash(value) {
  let h = 0x811c9dc5;
  const str = String(value);
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

function paceText(seconds, distanceKm) {
  if (!(seconds > 0) || !(distanceKm > 0)) return '';
  const perKm = Math.round(seconds / distanceKm);
  return `${Math.floor(perKm / 60)}:${String(perKm % 60).padStart(2, '0')}`;
}

/** Deterministic archived week key for one parsed CSV session. */
export function workoutCsvArchiveKey(session) {
  return `arch:import:og_${hash(session?.key)}`;
}

/**
 * Preview counts for the import confirmation: how many sessions are new, how
 * many duplicate keys already exist and will be skipped, and which convention
 * columns the parser detected.
 */
export function previewWorkoutCsvImport(state, parsed) {
  const sessions = Array.isArray(parsed?.sessions) ? parsed.sessions : [];
  const existing = state?.weeks && typeof state.weeks === 'object' ? state.weeks : {};
  let duplicates = 0;
  for (const session of sessions) {
    if (existing[workoutCsvArchiveKey(session)]) duplicates += 1;
  }
  const detected = parsed?.detected || {};
  return {
    totalSessions: sessions.length,
    newSessions: sessions.length - duplicates,
    duplicates,
    includesConventions: detected.includesConventions === true,
    includesSides: detected.includesSides === true,
    includesAssistBand: detected.includesAssistBand === true,
    targetUnit: parsed?.targetUnit === 'lbs' ? 'lbs' : 'kg',
  };
}

/**
 * Map parsed sessions into archived week records. It mutates the supplied state
 * intentionally; the caller persists that same object. Existing archive keys
 * are skipped, so re-importing the same file is idempotent.
 *
 * Strength sets land in `lifts`; cardio rows land in `runSessions` as runs so
 * openGym treadmill/rower history is not silently dropped.
 *
 * @param {any} state
 * @param {ReturnType<typeof parseWorkoutCsv>} parsed
 * @param {{ resolveName?: (name: string) => string|null }} [opts]
 */
export function applyWorkoutCsvImport(state, parsed, opts = {}) {
  const resolveName = typeof opts.resolveName === 'function' ? opts.resolveName : () => null;
  if (!state.weeks || typeof state.weeks !== 'object') state.weeks = {};
  if (!Array.isArray(state.customExercises)) state.customExercises = [];

  const added = [];
  const skipped = [];
  const custom = new Set(state.customExercises);
  let sets = 0;
  let runs = 0;

  for (const session of parsed.sessions || []) {
    const sessionId = `og_${hash(session.key)}`;
    const key = `arch:import:${sessionId}`;
    if (state.weeks[key]) { skipped.push(key); continue; }

    const lifts = {};
    const liftOrder = [];
    for (const [rawName, rawSets] of Object.entries(session.entries || {})) {
      const candidate = externalCanonicalCandidate(rawName);
      const resolved = resolveName(candidate);
      const name = String(resolved || candidate).trim();
      if (!name || !Array.isArray(rawSets) || !rawSets.length) continue;
      if (!lifts[name]) { lifts[name] = []; liftOrder.push(name); }
      const mappedSets = rawSets.map((rawSet) => {
        if (!rawSet || typeof rawSet !== 'object') return rawSet;
        const hasConvention = rawSet.loadMode || rawSet.loadModel || rawSet.basis || rawSet.sides || rawSet.assistKg || rawSet.band;
        if (!hasConvention) return rawSet;
        if (rawSet.calcVersion === 2 && rawSet.calc) return rawSet;
        return Object.assign({}, rawSet, stampCompletedSet(rawSet, name, state));
      });
      lifts[name].push(...mappedSets);
      sets += mappedSets.length;
      // A name the catalogue does not know is a legitimate custom exercise.
      if (resolved == null) custom.add(name);
    }

    const cardio = Array.isArray(session.cardio)
      ? session.cardio.filter((item) => item && ((item.distanceKm || 0) > 0 || (item.seconds || 0) > 0))
      : [];
    if (!liftOrder.length && !cardio.length) continue;

    const day = session.day;
    const week = {
      activationId: 'imported',
      programId: 'imported',
      sessionId,
      sessionTitle: session.name || 'Imported Workout',
      source: 'csv-import',
      sourceActivityId: session.key,
      dates: { [day]: session.date },
      lifts: { [day]: lifts },
      liftOrder: { [day]: liftOrder },
      liftMeta: { [day]: {} },
      notes: { [day]: session.note || '' },
      // Session RPE stays absent when the source has none. Load is derived at
      // READ time from per-set RPE/RIR (js/metrics/training-load.js); writing a
      // derived mean here would fabricate athlete-entered data and change exports.
      gymRpe: { [day]: '' },
      bodyWeight: {},
      // A cardio-only session must not masquerade as a strength activity.
      gymStats: { [day]: liftOrder.length ? { time: durationText(session.duration), avgHR: '', maxHR: '', cals: '' } : {} },
      sessionStatus: { [day]: 'finished' },
      runs: {},
      runSessions: {},
    };

    if (cardio.length) {
      const distanceKm = cardio.reduce((sum, item) => sum + (item.distanceKm || 0), 0);
      const seconds = cardio.reduce((sum, item) => sum + (item.seconds || 0), 0)
        || (session.duration > 0 ? session.duration / 1000 : 0);
      const runName = cardio.length === 1 ? cardio[0].name : (session.name || 'Cardio');
      const startTs = Number.isFinite(session.start)
        ? session.start
        : new Date(`${session.date}T12:00:00`).getTime();
      upsertRunSession(week, day, {
        dist: distanceKm > 0 ? distanceKm.toFixed(2) : '',
        time: durationText(seconds * 1000),
        pace: paceText(seconds, distanceKm),
        // No session-level RPE column exists in these exports; never invent one.
        rpe: '',
        avgHR: '',
        maxHR: '',
        elev: '',
        descent: '',
        cals: '',
        avgCadence: '',
        trainingEffect: '',
        anaerobicTE: '',
        hrZones: null,
        splits: null,
        notes: '',
      }, {
        sessionId: `run_csv_${hash(session.key)}`,
        source: 'csv-import',
        localDate: session.date,
        startTs,
      });
      if (!liftOrder.length) week.sessionTitle = runName || 'Imported Cardio';
      runs++;
    }

    state.weeks[key] = week;
    added.push(key);
  }

  state.customExercises = [...custom];
  return { added, skipped, sets, runs };
}
