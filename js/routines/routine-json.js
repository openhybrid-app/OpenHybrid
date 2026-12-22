// @ts-check
// =============================================================================
// ROUTINE JSON (js/routines/routine-json.js)
//
// Portable individual routine template: one saved session (exercises, sets,
// reps, loads, shape/load convention and rest). It never includes history,
// settings, playback/activity identities, folders, or executable content.
// Parsing returns a transparent adjustment report and duplicate fingerprints
// so the import UI can preview every coercion/drop and require an explicit
// choice before writing. Version 1 is the initial document format.
// =============================================================================
import { isUnsafeRecordKey } from '../util.js';
import { MAX_ROUTINE_LIFTS, MAX_ROUTINE_NOTE, MAX_ROUTINE_SETS, newRoutineId, normalizeRoutineCategory } from './store.js';
import { isGroupId } from '../workout/superset.js';
import { validLoadModelFields, WORK_LOAD_MODES } from '../workout/set-conventions.js';
import { isProgressionStyle } from '../programs/progression-style.js';

export const ROUTINE_FILE_FORMAT = 'openhybrid-routine';
export const ROUTINE_FILE_VERSION = 1;
export const ROUTINE_PREVIEW_ADJUSTMENT_LIMIT = 16;

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_FIELDS = new Set(['title', 'badge', 'color', 'desc', 'runs', 'lifts']);
const PRESCRIPTION_KEYS = new Set([
  'sets', 'reps', 'weight', 'restSec', 'mode', 'sec', 'dist',
  'bw', 'band', 'loadMode', 'assistKg', 'basis',
  'targetRirMin', 'targetRirMax', 'targetRpeMin', 'targetRpeMax',
  'groupId', 'loadModel',
]);
const ENVELOPE_KEYS = new Set(['format', 'version', 'exportedAt', 'routine']);
const ROUTINE_KEYS = new Set([
  'name', 'note', 'category', 'days', 'prescriptions',
  'totalWeeks', 'weeklyVolModifiers', 'progressionStyle',
]);
const MAX_REPORT_ITEMS = 200;
const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const str = (value, fallback = '') => (typeof value === 'string' ? value : fallback);
const round2 = (value) => Math.round(Number(value) * 100) / 100;

function sealValue(value) {
  if (value === undefined) return '(missing)';
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    if (typeof value === 'string' && value.length > 160) return `${value.slice(0, 157)}…`;
    return value;
  }
  let text;
  try { text = JSON.stringify(value); } catch { text = String(value); }
  if (typeof text !== 'string') text = String(value);
  return text.length > 160 ? `${text.slice(0, 157)}…` : text;
}

function createReport() {
  /** @type {Array<{path:string, original:any, used:any, reason:string}>} */
  const adjustments = [];
  let total = 0;
  return {
    /** @param {string} path @param {any} original @param {any} used @param {string} reason */
    add(path, original, used, reason) {
      total += 1;
      if (adjustments.length >= MAX_REPORT_ITEMS) return;
      adjustments.push({ path, original: sealValue(original), used: sealValue(used), reason });
    },
    finish() {
      return {
        adjustments,
        adjustmentCount: total,
        adjustmentsTruncated: total > adjustments.length,
      };
    },
  };
}

function note(report, path, original, used, reason) {
  if (report) report.add(path, original, used, reason);
}

/** Normalize one routine prescription with bounds and an adjustment report. */
function normalizePrescription(raw, path, report = null) {
  if (!isRecord(raw)) {
    note(report, path, raw, null, 'prescription must be an object; omitted');
    return null;
  }
  for (const key of Object.keys(raw)) {
    if (!PRESCRIPTION_KEYS.has(key)) note(report, `${path}.${key}`, raw[key], null, 'unsupported field ignored');
  }
  const rawSets = raw.sets;
  const sets = Number.isFinite(Number(rawSets)) ? Math.round(Number(rawSets)) : 0;
  if (!(sets >= 1 && sets <= MAX_ROUTINE_SETS)) {
    note(report, `${path}.sets`, rawSets, null, `sets must be between 1 and ${MAX_ROUTINE_SETS}; prescription omitted`);
    return null;
  }
  if (rawSets !== sets) note(report, `${path}.sets`, rawSets, sets, 'sets rounded to a whole number');
  /** @type {Record<string, any>} */
  const out = { sets };
  if (raw.reps !== undefined && raw.reps !== null && raw.reps !== '') {
    const reps = String(raw.reps).trim().slice(0, 24);
    if (reps) {
      if (reps !== raw.reps) note(report, `${path}.reps`, raw.reps, reps, 'reps converted to bounded text');
      out.reps = reps;
    }
  }
  for (const [key, lo, hi] of /** @type {Array<[string, number, number]>} */ ([
    ['weight', 0, 500],
    ['restSec', 0, 900],
    ['sec', 0, 86400],
    ['dist', 0, 100000],
  ])) {
    if (raw[key] === undefined || raw[key] === null || raw[key] === '') continue;
    const number = Number(raw[key]);
    if (!Number.isFinite(number)) {
      note(report, `${path}.${key}`, raw[key], null, `${key} must be a finite number; omitted`);
      continue;
    }
    let used = round2(Math.max(lo, Math.min(hi, number)));
    if (key === 'weight' && used <= 0) {
      note(report, `${path}.${key}`, raw[key], null, 'weight must be positive; omitted');
      continue;
    }
    if (used !== number) note(report, `${path}.${key}`, raw[key], used, `${key} rounded/clamped to ${lo}–${hi}`);
    out[key] = used;
  }
  if (raw.mode !== undefined) {
    if (raw.mode === 'time' || raw.mode === 'distance' || raw.mode === 'reps') {
      if (raw.mode !== 'reps') out.mode = raw.mode;
    } else note(report, `${path}.mode`, raw.mode, null, 'unsupported set shape; omitted');
  }
  if (raw.basis !== undefined) {
    if (['each', 'total', 'per-side'].includes(raw.basis)) out.basis = raw.basis;
    else note(report, `${path}.basis`, raw.basis, null, 'unsupported weight basis; omitted');
  }
  if (raw.loadMode !== undefined) {
    if (WORK_LOAD_MODES.includes(raw.loadMode)) out.loadMode = raw.loadMode;
    else note(report, `${path}.loadMode`, raw.loadMode, null, 'unsupported load mode; omitted');
  }
  if (raw.bw !== undefined) {
    if (raw.bw === true) out.bw = true;
    else if (raw.bw !== false) note(report, `${path}.bw`, raw.bw, null, 'expected boolean; omitted');
  }
  if (raw.band !== undefined) {
    if (['L', 'M', 'H'].includes(raw.band)) out.band = raw.band;
    else note(report, `${path}.band`, raw.band, null, 'band must be L, M or H; omitted');
  }
  if (raw.assistKg !== undefined && raw.assistKg !== '') {
    const value = Number(raw.assistKg);
    if (Number.isFinite(value) && value >= 0 && value <= 10000) {
      const used = round2(value);
      if (used !== value) note(report, `${path}.assistKg`, raw.assistKg, used, 'assistance rounded to two decimals');
      out.assistKg = used;
    } else note(report, `${path}.assistKg`, raw.assistKg, null, 'assistance must be 0–10000 kg; omitted');
  }
  for (const [key, lo, hi] of /** @type {Array<[string, number, number]>} */ ([
    ['targetRirMin', 0, 4], ['targetRirMax', 0, 4], ['targetRpeMin', 6, 10], ['targetRpeMax', 6, 10],
  ])) {
    if (raw[key] === undefined || raw[key] === null || raw[key] === '') continue;
    const number = Number(raw[key]);
    if (Number.isFinite(number) && number >= lo && number <= hi) out[key] = number;
    else note(report, `${path}.${key}`, raw[key], null, `${key} must be between ${lo} and ${hi}; omitted`);
  }
  if (out.targetRirMin != null && out.targetRirMax != null && out.targetRirMin > out.targetRirMax) {
    note(report, `${path}.targetRirMin`, out.targetRirMin, null, 'minimum RIR exceeded maximum; omitted');
    delete out.targetRirMin;
    delete out.targetRirMax;
  }
  if (out.targetRpeMin != null && out.targetRpeMax != null && out.targetRpeMin > out.targetRpeMax) {
    note(report, `${path}.targetRpeMin`, out.targetRpeMin, null, 'minimum RPE exceeded maximum; omitted');
    delete out.targetRpeMin;
    delete out.targetRpeMax;
  }
  if (raw.groupId !== undefined) {
    if (isGroupId(raw.groupId)) out.groupId = raw.groupId;
    else note(report, `${path}.groupId`, raw.groupId, null, 'superset id is invalid; omitted');
  }
  if (raw.loadModel !== undefined) {
    if (!isRecord(raw.loadModel)) note(report, `${path}.loadModel`, raw.loadModel, null, 'expected a load convention object; omitted');
    else {
      const clean = validLoadModelFields(raw.loadModel);
      if (Object.keys(clean).length) out.loadModel = clean;
      if (Object.keys(clean).length !== Object.keys(raw.loadModel).length) {
        note(report, `${path}.loadModel`, raw.loadModel, clean, 'unsupported load convention fields ignored');
      }
    }
  }
  return out;
}

function normalizeDayContent(raw, report, path) {
  if (!isRecord(raw)) {
    note(report, path, raw, null, 'day must be an object; omitted');
    return null;
  }
  for (const key of Object.keys(raw)) {
    if (!DAY_FIELDS.has(key)) note(report, `${path}.${key}`, raw[key], null, 'unsupported field ignored');
  }
  if (raw.lifts !== undefined && !Array.isArray(raw.lifts)) {
    note(report, `${path}.lifts`, raw.lifts, [], 'exercises must be a list; omitted');
  }
  const names = [];
  for (const item of Array.isArray(raw.lifts) ? raw.lifts : []) {
    if (typeof item === 'string' && item.trim() && !isUnsafeRecordKey(item.trim())) {
      const name = item.trim().slice(0, 120);
      if (!names.includes(name)) names.push(name);
      if (names.length >= MAX_ROUTINE_LIFTS) break;
    } else {
      note(report, `${path}.lifts`, item, null, 'invalid exercise name omitted');
    }
  }
  const field = (key, fallback) => {
    const value = raw[key];
    if (typeof value === 'string') return value.slice(0, 500);
    if (value !== undefined) note(report, `${path}.${key}`, value, fallback, 'expected text; using default');
    return fallback;
  };
  return {
    title: field('title', 'Session'),
    badge: field('badge', 'Routine'),
    color: field('color', 'var(--accent-blue)'),
    desc: field('desc', ''),
    runs: field('runs', 'Rest'),
    lifts: names,
  };
}

/**
 * Normalize plan-like routine content (both exported files and stored routines)
 * into portable template content, reporting every adjustment.
 * @param {any} source
 * @param {any} report
 */
function routineContent(source, report = null) {
  if (isRecord(source)) {
    for (const key of Object.keys(source)) {
      if (!ROUTINE_KEYS.has(key)) {
        // Stored routines also carry identity/timestamps/folder labels; those
        // are expected storage fields, not suspicious imported content, so
        // only report unknown fields for imported parsing (report supplied by
        // inspectRoutineFile passes through here with the same helper).
        if (report && !['id', 'kind', 'folderId', 'createdAt', 'updatedAt', 'source', 'sortOrder'].includes(key)) {
          note(report, `routine.${key}`, source[key], null, 'unsupported field ignored');
        }
      }
    }
  }
  const rawName = source?.name;
  const name = str(rawName).trim().slice(0, 120);
  if (!name) throw new Error('The routine has no name.');
  if (rawName !== name) note(report, 'routine.name', rawName, name, 'name trimmed or limited to 120 characters');
  const rawDays = source?.days;
  if (!isRecord(rawDays)) throw new Error('The routine has no day.');
  const days = {};
  const prescriptions = {};
  let exercises = 0;
  let sets = 0;
  for (const dayKey of Object.keys(rawDays)) {
    if (!DAY_KEYS.includes(dayKey)) {
      note(report, `routine.days.${dayKey}`, rawDays[dayKey], null, 'unsupported day key ignored');
      continue;
    }
    const dayPath = `routine.days.${dayKey}`;
    const day = normalizeDayContent(rawDays[dayKey], report, dayPath);
    if (!day) continue;
    const rawByLift = isRecord(source.prescriptions?.[dayKey]) ? source.prescriptions[dayKey] : null;
    if (!rawByLift && day.lifts.length) {
      note(report, `routine.prescriptions.${dayKey}`, source.prescriptions?.[dayKey], null, 'missing prescriptions; exercises omitted');
      day.lifts = [];
    }
    /** @type {Record<string, any>} */
    const dayPrescriptions = {};
    const kept = [];
    for (const lift of day.lifts) {
      if (Object.keys(dayPrescriptions).length >= MAX_ROUTINE_LIFTS) {
        note(report, `${dayPath}.lifts`, lift, null, 'routine lift limit reached; omitted');
        continue;
      }
      const rawPrescription = rawByLift?.[lift];
      const prescription = normalizePrescription(rawPrescription, `routine.prescriptions.${dayKey}.${lift}`, report);
      if (!prescription) continue;
      dayPrescriptions[lift] = prescription;
      kept.push(lift);
      exercises += 1;
      sets += prescription.sets;
    }
    if (rawByLift) {
      for (const lift of Object.keys(rawByLift)) {
        if (!kept.includes(lift) && !day.lifts.includes(lift)) {
          note(report, `routine.prescriptions.${dayKey}.${lift}`, rawByLift[lift], null, 'exercise is not on this day; prescription omitted');
        }
      }
    }
    if (!kept.length) continue;
    day.lifts = kept;
    days[dayKey] = day;
    prescriptions[dayKey] = dayPrescriptions;
  }
  if (!exercises) throw new Error('The routine has no exercises.');
  const noteRaw = source?.note;
  let noteText = '';
  if (noteRaw !== undefined && noteRaw !== null && noteRaw !== '') {
    if (typeof noteRaw !== 'string') note(report, 'routine.note', noteRaw, null, 'expected text; omitted');
    else {
      noteText = noteRaw.trim().slice(0, MAX_ROUTINE_NOTE);
      if (noteText !== noteRaw) note(report, 'routine.note', noteRaw, noteText, 'note trimmed or limited to 500 characters');
    }
  }
  const category = normalizeRoutineCategory(source?.category);
  let rawCategory = source?.category;
  if (rawCategory != null && rawCategory !== '' && !category) {
    note(report, 'routine.category', rawCategory, null, 'unknown category; omitted');
  }
  let weeklyVolModifiers;
  if (isRecord(source?.weeklyVolModifiers)) {
    weeklyVolModifiers = JSON.parse(JSON.stringify(source.weeklyVolModifiers));
  }
  let progressionStyle;
  if (source?.progressionStyle !== undefined) {
    if (isProgressionStyle(source.progressionStyle)) progressionStyle = source.progressionStyle;
    else note(report, 'routine.progressionStyle', source.progressionStyle, null, 'unsupported progression style; omitted');
  }
  return {
    name,
    ...(noteText ? { note: noteText } : {}),
    ...(category ? { category } : {}),
    days,
    prescriptions,
    totalWeeks: 1,
    ...(weeklyVolModifiers ? { weeklyVolModifiers } : {}),
    ...(progressionStyle ? { progressionStyle } : {}),
  };
}

/** Portable routine document for one stored routine. */
export function buildRoutineFile(routine) {
  return {
    format: ROUTINE_FILE_FORMAT,
    version: ROUTINE_FILE_VERSION,
    exportedAt: new Date().toISOString(),
    routine: routineContent(routine, null),
  };
}

/**
 * Parse a routine file (or bare exported routine object), returning normalized
 * content and every adjustment.
 * @param {string} text
 */
export function inspectRoutineFile(text) {
  let parsed;
  try { parsed = JSON.parse(String(text || '')); }
  catch { throw new Error('That file is not valid JSON.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('That file is not a routine.');
  if (parsed.format && parsed.format !== ROUTINE_FILE_FORMAT) throw new Error('That JSON is not an openHybrid routine.');
  if (typeof parsed.version === 'number' && parsed.version > ROUTINE_FILE_VERSION) {
    throw new Error('This routine was exported by a newer version of openHybrid. Update the app, then import it.');
  }
  if (parsed.version !== undefined && parsed.version !== null && parsed.version !== ROUTINE_FILE_VERSION) {
    throw new Error('That routine file uses an unsupported version.');
  }
  const report = createReport();
  const envelope = isRecord(parsed) && isRecord(parsed.routine);
  if (envelope) {
    for (const key of Object.keys(parsed)) {
      if (!ENVELOPE_KEYS.has(key)) note(report, `file.${key}`, parsed[key], null, 'unsupported field ignored');
    }
  }
  const source = envelope ? parsed.routine : parsed;
  const content = routineContent(source, report);
  return { routine: content, ...report.finish() };
}

export function parseRoutineFile(text) {
  return inspectRoutineFile(text).routine;
}

function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(',')}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalStringify(value[key])}`).join(',')}}`;
}

/** Stable content fingerprint for duplicate routine warnings. */
export function routineFingerprint(routine) {
  let content;
  try { content = routineContent(routine, null); } catch { content = routine; }
  const canonical = canonicalStringify(content);
  let hash = 2166136261;
  for (let index = 0; index < canonical.length; index += 1) {
    hash ^= canonical.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `routine-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/** Existing routines whose normalized template content matches this one. */
export function findDuplicateRoutines(routine, routines = []) {
  let target;
  try { target = routineFingerprint(routine); } catch { return []; }
  const matches = [];
  for (const entry of Array.isArray(routines) ? routines : []) {
    let fingerprint;
    try { fingerprint = routineFingerprint(entry); } catch { continue; }
    if (fingerprint === target) matches.push({ id: String(entry?.id || ''), name: String(entry?.name || 'Untitled routine') });
  }
  return matches;
}

function formatValue(value) {
  if (value === null) return '(none)';
  if (value === undefined) return '(missing)';
  if (typeof value === 'string') return JSON.stringify(value);
  return String(value);
}

/** Human-readable preview lines for routine import confirmation. */
export function routineImportPreviewLines(routine, report = {}, duplicates = []) {
  const lines = [];
  let lifts = 0;
  let sets = 0;
  for (const byLift of Object.values(routine?.prescriptions || {})) {
    for (const prescription of Object.values(byLift || {})) {
      lifts += 1;
      sets += Number(prescription?.sets) || 0;
    }
  }
  lines.push(`${routine?.name || 'Routine'} · ${lifts} exercise${lifts === 1 ? '' : 's'} · ${sets} set${sets === 1 ? '' : 's'}`);
  if (routine?.note) lines.push('Includes a routine note.');
  if (Array.isArray(duplicates) && duplicates.length) {
    const names = duplicates.map((item) => `"${item?.name || 'Untitled routine'}"`).join(', ');
    lines.push('');
    lines.push(`Duplicate warning: ${names} already ${duplicates.length === 1 ? 'matches' : 'match'} this routine content. Choose Import another copy to add a second copy, or Cancel to keep your routines unchanged.`);
  }
  const adjustments = Array.isArray(report?.adjustments) ? report.adjustments : [];
  const count = Math.max(Number(report?.adjustmentCount) || 0, adjustments.length);
  if (count > 0) {
    lines.push('');
    lines.push(`${count} normalization adjustment${count === 1 ? '' : 's'} will be applied:`);
    for (const item of adjustments.slice(0, ROUTINE_PREVIEW_ADJUSTMENT_LIMIT)) {
      lines.push(`• ${item.path}: ${formatValue(item.original)} → ${formatValue(item.used)} — ${item.reason}`);
    }
    const shown = Math.min(adjustments.length, ROUTINE_PREVIEW_ADJUSTMENT_LIMIT);
    if (count > shown) lines.push(`…and ${count - shown} more adjustment${count - shown === 1 ? '' : 's'} (total ${count}).`);
  } else {
    lines.push('');
    lines.push('No normalization changes are needed.');
  }
  lines.push('');
  lines.push('Routine files carry template content only: history, folders, settings, playback identities and personal setup definitions are not included.');
  lines.push('The routine is added to your routine library as a template. Nothing is saved until you confirm.');
  return lines;
}

/** Create a fresh stored routine record from normalized content. */
export function createImportedRoutine(content, existingIds = []) {
  const ids = new Set(existingIds);
  let id;
  do {
    id = newRoutineId();
  } while (ids.has(id));
  const stamp = new Date().toISOString();
  return {
    kind: 'routine',
    id,
    name: content.name,
    folderId: null,
    createdAt: stamp,
    updatedAt: stamp,
    source: { activityId: null, programId: null, day: null, date: null, imported: true },
    ...(content.note ? { note: content.note } : {}),
    ...(content.category ? { category: content.category } : {}),
    days: JSON.parse(JSON.stringify(content.days)),
    prescriptions: JSON.parse(JSON.stringify(content.prescriptions)),
    totalWeeks: 1,
    weeklyVolModifiers: content.weeklyVolModifiers
      ? JSON.parse(JSON.stringify(content.weeklyVolModifiers))
      : { 1: { sets: 3, reps: 10, intensityLabel: '' } },
    ...(content.progressionStyle ? { progressionStyle: content.progressionStyle } : {}),
  };
}

export function routineFilename(routine) {
  const safe = String(routine?.name || 'openhybrid-routine')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'openhybrid-routine';
  return `${safe}.json`;
}

