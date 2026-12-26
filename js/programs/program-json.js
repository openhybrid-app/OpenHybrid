// @ts-check
// =============================================================================
// PLAN JSON (js/programs/program-json.js)
//
// A portable, human-readable plan file: openHybrid can export any program and
// import it on another device. Only plan content is included — no history,
// health data, account data or executable content. Imported plans become normal
// custom programs and never overwrite a catalog/shared program.
//
// V1-PROGRAM-JSON-SILENT: parsing also returns a transparent adjustment report
// (path, original → used, reason) and duplicate fingerprints so the import UI
// can preview every clamp/drop/coercion and require an explicit choice before
// writing. Existing v1 files remain fully readable.
// =============================================================================

import { secureRandomSuffix } from '../util/secure-id.js';
import { isUnsafeRecordKey } from '../util.js';
import { normalizeEffortTarget } from '../workout/adaptive-progression.js';
import { isProgressionStyle } from './progression-style.js';
import { validLoadModelFields } from '../workout/set-conventions.js';
import { normalizeDayActivity, DAY_ACTIVITY_FIELDS } from './hybrid-plan.js';
import { normalizeDayBlueprint } from './week-overrides.js';
import { normalizeProgramPrescriptionPlan, validateProgramPrescriptionPlan } from '../prescription/model.js';
import { normalizeDeloadRule } from '../progression/policy.js';

export const PLAN_FILE_FORMAT = 'openhybrid-plan';
export const PLAN_FILE_VERSION = 2;

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const PLAN_KEYS = new Set([
  'name', 'totalWeeks', 'tagline', 'description', 'category', 'difficulty',
  'equipment', 'goals', 'days', 'prescriptions', 'weekOverrides', 'weeklyVolModifiers',
  'progressionStyle', 'progressionModel', 'prescriptionPlan', 'deloadRule', 'dossier', 'notes',
]);
const ENVELOPE_KEYS = new Set(['format', 'version', 'exportedAt', 'plan']);
const DAY_FIELDS = new Set(['title', 'badge', 'color', 'desc', 'runs', 'lifts', 'activity', 'progressionStyle']);
const ACTIVITY_FIELDS = new Set(DAY_ACTIVITY_FIELDS);
const INTERVAL_FIELDS = new Set(['reps', 'workSec', 'workM', 'restSec']);
const WEEK_FIELDS = new Set(['sets', 'reps', 'intensityLabel', 'deload']);
const TARGET_KEYS = new Set([
  'sets', 'reps', 'restSec', 'weight',
  'targetRirMin', 'targetRirMax', 'targetRpeMin', 'targetRpeMax',
  'rirMin', 'rirMax',
  // Additive v2 structured prescription fields: set shape, load identity and
  // convention snapshot preferences. Older apps ignore them; this app bounds
  // and normalizes every one and reports any clamp/drop.
  'mode', 'sec', 'dist', 'loadMode', 'bw', 'band', 'assistKg', 'basis',
  'loadModel', 'groupId',
  // Additive coaching metadata: tempo, exercise note, alternatives.
  'tempo', 'notes', 'alternatives', 'progressionStyle',
]);
const LOAD_MODEL_KEYS = new Set([
  'loadClass', 'laterality', 'sideStructure', 'implementsMovedPerRep',
  'weightEntry', 'repEntry', 'sideUnit', 'defaultShape', 'optionalAddedResistance',
  'supportsAssistance', 'bodyMassAssistance', 'e1rmPolicy', 'sideLogging', 'side',
]);
const DOSSIER_KEYS = new Set(['creator', 'focus', 'philosophy']);
const EFFORT_KEYS = ['targetRirMin', 'targetRirMax', 'targetRpeMin', 'targetRpeMax', 'rirMin', 'rirMax'];
const MAX_REPORT_ITEMS = 200;
export const PLAN_PREVIEW_ADJUSTMENT_LIMIT = 16;

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const str = (value, fallback = '') => (typeof value === 'string' ? value : fallback);
const strings = (value) => (Array.isArray(value)
  ? value.filter((item) => typeof item === 'string' && item.trim() && !isUnsafeRecordKey(item.trim()))
  : []);

/** Serialize an original/used value for durable adjustment reports. */
function sealReportValue(value) {
  if (value === undefined) return '(missing)';
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    if (typeof value === 'string' && value.length > 160) return `${value.slice(0, 157)}…`;
    return value;
  }
  let text;
  try { text = JSON.stringify(value); }
  catch { text = String(value); }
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
      adjustments.push({
        path,
        original: sealReportValue(original),
        used: sealReportValue(used),
        reason,
      });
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

function noteUnknownKeys(report, basePath, source, allowed) {
  if (!report || !isRecord(source)) return;
  for (const key of Object.keys(source)) {
    if (!allowed.has(key)) note(report, `${basePath}.${key}`, source[key], null, 'unsupported field ignored');
  }
}

function stringField(report, path, source, key, fallback, missingIsDefault = true) {
  const raw = source?.[key];
  if (typeof raw === 'string') return raw;
  if (raw === undefined && missingIsDefault) return fallback;
  note(report, path, raw, fallback, missingIsDefault ? 'expected text; using default' : 'expected text; omitted');
  return fallback;
}

/** @param {any} days @param {any} report */
function normalizeDays(days, report = null) {
  const out = {};
  if (isRecord(days)) noteUnknownKeys(report, 'days', days, new Set(DAY_KEYS));
  else if (days !== undefined) note(report, 'days', days, null, 'days must be an object; using rest days');
  for (const day of DAY_KEYS) {
    const rawDay = days?.[day];
    const validDay = isRecord(rawDay);
    if (rawDay !== undefined && !validDay) {
      note(report, `days.${day}`, rawDay, { title: 'Rest' }, 'invalid day; reset to Rest');
    }
    const source = validDay ? rawDay : {};
    if (validDay) noteUnknownKeys(report, `days.${day}`, source, DAY_FIELDS);
    const title = stringField(report, `days.${day}.title`, source, 'title', 'Rest');
    const badgeFallback = source.title === 'Rest' ? 'Rest' : 'Training';
    const badge = stringField(report, `days.${day}.badge`, source, 'badge', badgeFallback);
    const color = stringField(report, `days.${day}.color`, source, 'color', 'var(--text-muted)');
    const desc = stringField(report, `days.${day}.desc`, source, 'desc', '');
    const runs = stringField(report, `days.${day}.runs`, source, 'runs', 'Rest');
    const rawLifts = source.lifts;
    let lifts = [];
    if (rawLifts === undefined) {
      lifts = [];
    } else if (!Array.isArray(rawLifts)) {
      note(report, `days.${day}.lifts`, rawLifts, [], 'exercises must be a list; omitted');
    } else {
      lifts = strings(rawLifts);
      const dropped = rawLifts.filter((item) => !(typeof item === 'string' && item.trim() && !isUnsafeRecordKey(item.trim())));
      if (dropped.length) {
        note(
          report,
          `days.${day}.lifts`,
          dropped.length === 1 ? dropped[0] : dropped,
          lifts,
          `${dropped.length} invalid, empty or unsafe exercise name${dropped.length === 1 ? '' : 's'} omitted`,
        );
      }
    }
    let activity;
    if (validDay && source.activity !== undefined) {
      if (!isRecord(source.activity)) {
        note(report, `days.${day}.activity`, source.activity, null, 'activity must be an object; omitted');
      } else {
        noteUnknownKeys(report, `days.${day}.activity`, source.activity, ACTIVITY_FIELDS);
        if (isRecord(source.activity.intervals)) {
          noteUnknownKeys(report, `days.${day}.activity.intervals`, source.activity.intervals, INTERVAL_FIELDS);
        }
        const normalized = normalizeDayActivity(source.activity);
        if (!normalized) {
          note(report, `days.${day}.activity`, source.activity, null, 'unsupported activity modality; omitted');
        } else {
          activity = normalized;
          if (JSON.stringify(normalized) !== JSON.stringify(source.activity)) {
            note(report, `days.${day}.activity`, source.activity, normalized, 'activity fields normalized/clamped');
          }
        }
      }
    }
    const dayOut = { title, badge, color, desc, runs, lifts };
    if (activity) dayOut.activity = activity;
    if (validDay && source.progressionStyle !== undefined) {
      if (isProgressionStyle(source.progressionStyle)) dayOut.progressionStyle = source.progressionStyle;
      else note(report, `days.${day}.progressionStyle`, source.progressionStyle, null, 'unsupported progression style; omitted');
    }
    out[day] = dayOut;
  }
  return out;
}

// Per-exercise targets. Additive in v1: an older app ignores the field, a newer
// app importing an older file simply gets the week modifier. Only lifts the day
// actually contains survive, and every value is bounded (an imported file must
// not be able to write 9,999 sets or a 500 kg starting load). Every clamp/drop
// is recorded in `report` so the importer can show original → used + reason.
function normalizePrescriptions(source, days, report = null, basePath = 'prescriptions') {
  const out = {};
  if (source === undefined) return out;
  if (!isRecord(source)) {
    note(report, basePath, source, null, 'expected a day target map; omitted');
    return out;
  }
  noteUnknownKeys(report, basePath, source, new Set(DAY_KEYS));
  const int = (value, lo, hi, fallback) => {
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
  };
  for (const day of DAY_KEYS) {
    const byLift = source[day];
    if (byLift == null) continue;
    if (!isRecord(byLift)) {
      note(report, `${basePath}.${day}`, byLift, null, 'invalid day target map; omitted');
      continue;
    }
    const lifts = new Set(days?.[day]?.lifts || []);
    const entry = {};
    for (const [name, target] of Object.entries(byLift)) {
      const targetPath = `${basePath}.${day}.${name}`;
      if (!lifts.has(name)) {
        note(report, targetPath, target, null, 'exercise is not on this day; target omitted');
        continue;
      }
      if (!isRecord(target)) {
        note(report, targetPath, target, null, 'target must be an object; omitted');
        continue;
      }
      noteUnknownKeys(report, targetPath, target, TARGET_KEYS);
      const rawSets = target.sets;
      const sets = int(rawSets, 1, 20, 0);
      if (!sets) {
        note(
          report,
          `${targetPath}.sets`,
          rawSets,
          null,
          rawSets === undefined ? 'sets is missing; target omitted' : 'sets must be between 1 and 20; target omitted',
        );
        continue;
      }
      if (rawSets !== undefined && rawSets !== sets) {
        note(report, `${targetPath}.sets`, rawSets, sets, 'sets rounded/clamped to 1–20');
      }
      const rawReps = target.reps;
      const reps = String(target.reps == null ? '8' : target.reps).trim().slice(0, 24) || '8';
      if (rawReps !== undefined && rawReps !== reps) {
        note(
          report,
          `${targetPath}.reps`,
          rawReps,
          reps,
          rawReps === null ? 'empty reps defaulted to 8' : typeof rawReps !== 'string' ? 'reps converted to text' : 'reps trimmed or limited to 24 characters',
        );
      }
      const item = { sets, reps };
      const rawRest = target.restSec;
      const rest = int(rawRest, 0, 900, 0);
      if (rawRest !== undefined) {
        if (rest > 0) {
          if (rawRest !== rest) note(report, `${targetPath}.restSec`, rawRest, rest, 'rest rounded/clamped to 0–900 seconds');
          item.restSec = rest;
        } else {
          note(report, `${targetPath}.restSec`, rawRest, null, Number(rawRest) === 0 ? 'zero rest omitted' : 'rest must be between 0 and 900 seconds; omitted');
        }
      } else if (rest > 0) {
        item.restSec = rest;
      }
      const rawWeight = target.weight;
      const weightNumber = Number(rawWeight);
      let weight = null;
      if (Number.isFinite(weightNumber) && weightNumber > 0) weight = Math.min(500, Math.round(weightNumber * 100) / 100);
      if (rawWeight !== undefined) {
        if (weight == null) {
          note(report, `${targetPath}.weight`, rawWeight, null, 'weight must be a positive number; omitted');
        } else {
          if (rawWeight !== weight) {
            note(
              report,
              `${targetPath}.weight`,
              rawWeight,
              weight,
              weightNumber > 500 ? 'weight clamped to 500 kg' : typeof rawWeight !== 'number' ? 'weight converted to number' : 'weight rounded to two decimals',
            );
          }
          item.weight = weight;
        }
      }
      const effort = normalizeEffortTarget(target);
      const hasEffortField = EFFORT_KEYS.some((key) => Object.prototype.hasOwnProperty.call(target, key));
      const rawEffort = Object.fromEntries(EFFORT_KEYS
        .filter((key) => Object.prototype.hasOwnProperty.call(target, key))
        .map((key) => [key, target[key]]));
      const directEffort = effort
        && Object.keys(rawEffort).every((key) => key === 'targetRirMin' || key === 'targetRirMax')
        && rawEffort.targetRirMin === effort.rirMin
        && rawEffort.targetRirMax === effort.rirMax;
      if (effort) {
        item.targetRirMin = effort.rirMin;
        item.targetRirMax = effort.rirMax;
      }
      if (hasEffortField && !directEffort) {
        if (!effort) {
          note(report, `${targetPath}.effort`, rawEffort, null, 'empty or invalid effort target; omitted');
        } else {
          note(
            report,
            `${targetPath}.effort`,
            rawEffort,
            { targetRirMin: effort.rirMin, targetRirMax: effort.rirMax },
            'effort target normalized to target RIR range',
          );
        }
      }
      // ── Additive v2 structured prescription fields ────────────────────────
      const rawMode = target.mode;
      if (rawMode !== undefined) {
        if (rawMode === 'time' || rawMode === 'distance' || rawMode === 'reps') {
          if (rawMode !== 'reps') item.mode = rawMode;
        } else {
          note(report, `${targetPath}.mode`, rawMode, null, 'unsupported set shape; omitted');
        }
      }
      const boundedNumber = (key, lo, hi, reason) => {
        const raw = target[key];
        if (raw === undefined) return;
        const numeric = Number(raw);
        if (!Number.isFinite(numeric) || numeric < lo || numeric > hi) {
          note(report, `${targetPath}.${key}`, raw, null, reason);
          return;
        }
        const used = Math.round(numeric * 100) / 100;
        if (raw !== used) note(report, `${targetPath}.${key}`, raw, used, `${key} normalized to a number between ${lo} and ${hi}`);
        item[key] = used;
      };
      boundedNumber('sec', 1, 86400, 'duration must be between 1 and 86400 seconds; omitted');
      boundedNumber('dist', 1, 100000, 'distance must be between 1 and 100000 metres; omitted');
      boundedNumber('assistKg', 0, 10000, 'assistance must be between 0 and 10000 kg; omitted');
      if (target.loadMode !== undefined) {
        if (['weighted', 'bodyweight', 'assisted', 'banded'].includes(target.loadMode)) {
          item.loadMode = target.loadMode;
        } else {
          note(report, `${targetPath}.loadMode`, target.loadMode, null, 'unsupported load mode; omitted');
        }
      }
      if (target.bw !== undefined) {
        if (target.bw === true) item.bw = true;
        else if (target.bw !== false) note(report, `${targetPath}.bw`, target.bw, null, 'expected boolean; omitted');
      }
      if (target.band !== undefined) {
        if (['L', 'M', 'H'].includes(target.band)) item.band = target.band;
        else note(report, `${targetPath}.band`, target.band, null, 'band must be L, M or H; omitted');
      }
      if (target.basis !== undefined) {
        if (['each', 'total', 'per-side'].includes(target.basis)) item.basis = target.basis;
        else note(report, `${targetPath}.basis`, target.basis, null, 'basis must be each, total or per-side; omitted');
      }
      if (target.groupId !== undefined) {
        if (typeof target.groupId === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(target.groupId)) item.groupId = target.groupId;
        else note(report, `${targetPath}.groupId`, target.groupId, null, 'superset id must be 1–40 letters, digits, _ or -; omitted');
      }
      if (target.loadModel !== undefined) {
        if (!isRecord(target.loadModel)) {
          note(report, `${targetPath}.loadModel`, target.loadModel, null, 'expected a load convention object; omitted');
        } else {
          const cleaned = validLoadModelFields(target.loadModel);
          const ignoredKeys = Object.keys(target.loadModel).filter((key) => !LOAD_MODEL_KEYS.has(key));
          if (ignoredKeys.length) {
            note(report, `${targetPath}.loadModel`, ignoredKeys.join(', '), null, 'unsupported load convention field ignored');
          }
          const invalidKeys = Object.keys(target.loadModel).filter((key) => LOAD_MODEL_KEYS.has(key) && !Object.hasOwn(cleaned, key));
          if (invalidKeys.length) {
            note(report, `${targetPath}.loadModel`, invalidKeys.join(', '), null, 'invalid load convention value omitted');
          }
          if (Object.keys(cleaned).length) item.loadModel = cleaned;
        }
      }
      // Additive coaching metadata.
      if (target.tempo !== undefined) {
        const raw = typeof target.tempo === 'string' ? target.tempo.trim() : '';
        if (/^\d-\d-\d$/.test(raw)) item.tempo = raw;
        else note(report, `${targetPath}.tempo`, target.tempo, null, 'tempo must use eccentric-pause-concentric digits (e.g. 3-1-2); omitted');
      }
      if (target.notes !== undefined) {
        if (typeof target.notes !== 'string') note(report, `${targetPath}.notes`, target.notes, null, 'expected text; omitted');
        else {
          const notes = target.notes.trim().slice(0, 240);
          if (notes) item.notes = notes;
          if (target.notes.trim().length > 240) note(report, `${targetPath}.notes`, target.notes, notes, 'note limited to 240 characters');
        }
      }
      if (target.alternatives !== undefined) {
        if (!Array.isArray(target.alternatives)) {
          note(report, `${targetPath}.alternatives`, target.alternatives, null, 'expected a list; omitted');
        } else {
          const clean = [];
          for (const value of target.alternatives) {
            const nameText = typeof value === 'string' ? value.trim().slice(0, 80) : '';
            if (!nameText || isUnsafeRecordKey(nameText)) continue;
            if (!clean.includes(nameText) && clean.length < 6) clean.push(nameText);
          }
          if (clean.length) item.alternatives = clean;
          if (clean.length !== target.alternatives.length) {
            note(report, `${targetPath}.alternatives`, target.alternatives, clean, 'invalid, duplicate or excess alternatives omitted');
          }
        }
      }
      if (target.progressionStyle !== undefined) {
        if (isProgressionStyle(target.progressionStyle)) item.progressionStyle = target.progressionStyle;
        else note(report, `${targetPath}.progressionStyle`, target.progressionStyle, null, 'unsupported progression style; omitted');
      }
      entry[name] = item;
    }
    if (Object.keys(entry).length) out[day] = entry;
  }
  return out;
}

function normalizeWeekOverrides(source, days, totalWeeks, report = null) {
  if (source === undefined) return {};
  if (!isRecord(source)) {
    note(report, 'weekOverrides', source, null, 'expected a week override map; omitted');
    return {};
  }
  const out = {};
  for (const [weekKey, raw] of Object.entries(source)) {
    if (!/^[1-9]\d*$/.test(weekKey) || Number(weekKey) > totalWeeks) {
      note(report, `weekOverrides.${weekKey}`, raw, null, 'invalid or out-of-range week override; ignored');
      continue;
    }
    if (!isRecord(raw)) {
      note(report, `weekOverrides.${weekKey}`, raw, null, 'expected a week override object; omitted');
      continue;
    }
    noteUnknownKeys(report, `weekOverrides.${weekKey}`, raw, new Set(['prescriptions', 'days']));
    let dayOverrides = null;
    if (raw.days !== undefined) {
      if (!isRecord(raw.days)) {
        note(report, `weekOverrides.${weekKey}.days`, raw.days, null, 'expected a day override map; omitted');
      } else {
        dayOverrides = {};
        noteUnknownKeys(report, `weekOverrides.${weekKey}.days`, raw.days, new Set(DAY_KEYS));
        for (const day of DAY_KEYS) {
          if (!(day in raw.days)) continue;
          if (!isRecord(raw.days[day])) {
            note(report, `weekOverrides.${weekKey}.days.${day}`, raw.days[day], null, 'invalid day override; omitted');
            continue;
          }
          const normalized = normalizeDayBlueprint({
            ...(days?.[day] || {}),
            ...raw.days[day],
            lifts: Array.isArray(raw.days[day].lifts) ? raw.days[day].lifts : [],
          });
          if (!Array.isArray(raw.days[day].lifts)) { delete normalized.lifts; normalized.lifts = []; }
          dayOverrides[day] = normalized;
          if (raw.days[day].progressionStyle !== undefined && !isProgressionStyle(raw.days[day].progressionStyle)) {
            note(report, `weekOverrides.${weekKey}.days.${day}.progressionStyle`, raw.days[day].progressionStyle, null, 'unsupported progression style; omitted');
          }
        }
        if (!Object.keys(dayOverrides).length) dayOverrides = null;
      }
    }
    const effectiveDays = dayOverrides
      ? { ...(days || {}), ...Object.fromEntries(Object.entries(dayOverrides).map(([day, bp]) => [day, bp])) }
      : days;
    const prescriptions = normalizePrescriptions(raw.prescriptions, effectiveDays, report, `weekOverrides.${weekKey}.prescriptions`);
    const entryOut = {};
    if (Object.keys(prescriptions).length) entryOut.prescriptions = prescriptions;
    if (dayOverrides) entryOut.days = dayOverrides;
    if (Object.keys(entryOut).length) out[weekKey] = entryOut;
  }
  return out;
}

function normalizeWeeks(source, totalWeeks, report = null) {
  if (source !== undefined && source !== null && !isRecord(source)) {
    note(report, 'weeklyVolModifiers', source, null, 'expected a week map; using defaults');
  }
  if (isRecord(source)) {
    for (const key of Object.keys(source)) {
      if (!/^[1-9]\d*$/.test(key)) {
        note(report, `weeklyVolModifiers.${key}`, source[key], null, 'invalid week key; ignored');
      } else if (Number(key) > totalWeeks) {
        note(report, `weeklyVolModifiers.${key}`, source[key], null, 'week is outside totalWeeks; ignored');
      }
    }
  }
  const out = {};
  for (let week = 1; week <= totalWeeks; week++) {
    const rawMod = source?.[week] ?? source?.[String(week)];
    const mod = rawMod && typeof rawMod === 'object' && !Array.isArray(rawMod) ? rawMod : null;
    if (rawMod !== undefined && rawMod !== null && !mod) {
      note(report, `weeklyVolModifiers.${week}`, rawMod, null, 'invalid week modifier; using defaults');
    }
    if (mod) {
      noteUnknownKeys(report, `weeklyVolModifiers.${week}`, mod, WEEK_FIELDS);
      if (mod.intensityLabel !== undefined && typeof mod.intensityLabel !== 'string') {
        note(report, `weeklyVolModifiers.${week}.intensityLabel`, mod.intensityLabel, '', 'expected text; omitted');
      }
      if (mod.deload !== undefined && typeof mod.deload !== 'boolean') {
        note(report, `weeklyVolModifiers.${week}.deload`, mod.deload, mod.deload ? true : null, mod.deload ? 'deload flag converted to boolean' : 'false deload flag omitted');
      } else if (mod.deload === false) {
        note(report, `weeklyVolModifiers.${week}.deload`, false, null, 'false deload flag omitted');
      }
    }
    const rawSets = mod?.sets ?? 3;
    const rawReps = mod?.reps ?? 10;
    const sets = Number.isFinite(Number(rawSets)) ? Math.max(1, Math.min(20, Math.round(Number(rawSets)))) : 3;
    const reps = Number.isFinite(Number(rawReps)) ? Math.max(1, Math.min(100, Math.round(Number(rawReps)))) : 10;
    if (mod && rawSets !== sets) {
      note(report, `weeklyVolModifiers.${week}.sets`, rawSets, sets, 'sets rounded/clamped to 1–20');
    }
    if (mod && rawReps !== reps) {
      note(report, `weeklyVolModifiers.${week}.reps`, rawReps, reps, 'reps rounded/clamped to 1–100');
    }
    out[String(week)] = {
      sets,
      reps,
      intensityLabel: str(mod?.intensityLabel),
      ...(mod?.deload ? { deload: true } : {}),
    };
  }
  return out;
}

/** @param {any} plan @param {ReturnType<typeof createReport>|null} report */
function planContent(plan, report = null) {
  if (isRecord(plan)) noteUnknownKeys(report, 'plan', plan, PLAN_KEYS);
  const rawWeeks = plan?.totalWeeks;
  const parsedWeeks = parseInt(String(rawWeeks), 10) || 12;
  const totalWeeks = Math.max(1, Math.min(104, parsedWeeks));
  if (rawWeeks !== undefined && rawWeeks !== totalWeeks) {
    const numeric = Number(rawWeeks);
    let reason = 'week count converted to a whole number';
    if (rawWeeks === null || !Number.isFinite(numeric) || Math.floor(numeric) === 0) {
      reason = 'invalid week count; defaulted to 12 weeks';
    } else if (numeric > 104) {
      reason = 'clamped to the maximum of 104 weeks';
    } else if (numeric < 1) {
      reason = 'clamped to at least 1 week';
    } else if (!Number.isInteger(numeric)) {
      reason = 'week count truncated to a whole number';
    }
    note(report, 'totalWeeks', rawWeeks, totalWeeks, reason);
  }
  const rawName = plan?.name;
  const name = str(rawName).trim();
  if (!name) throw new Error('The plan has no name.');
  if (rawName !== name) note(report, 'name', rawName, name, 'name trimmed');
  const sourceDays = plan?.days && typeof plan.days === 'object' ? plan.days : null;
  if (!sourceDays) throw new Error('The plan has no days.');
  const days = normalizeDays(sourceDays, report);
  const hasTraining = DAY_KEYS.some((day) => days[day].lifts.length || (days[day].runs && !/^rest$/i.test(days[day].runs)));
  if (!hasTraining) throw new Error('The plan has no training days.');

  const tagline = stringField(report, 'tagline', plan, 'tagline', '');
  const description = stringField(report, 'description', plan, 'description', '');
  const category = stringField(report, 'category', plan, 'category', 'custom');
  const difficulty = stringField(report, 'difficulty', plan, 'difficulty', 'intermediate');
  let notes = '';
  if (plan?.notes !== undefined) {
    if (typeof plan.notes === 'string') notes = plan.notes.trim().slice(0, 4000);
    else note(report, 'notes', plan.notes, null, 'expected text; omitted');
  }
  const listField = (key) => {
    const raw = plan?.[key];
    if (raw === undefined) return [];
    if (!Array.isArray(raw)) {
      note(report, key, raw, [], 'expected a list; omitted');
      return [];
    }
    const kept = strings(raw);
    const dropped = raw.filter((item) => !(typeof item === 'string' && item.trim() && !isUnsafeRecordKey(item.trim())));
    if (dropped.length) {
      note(report, key, dropped.length === 1 ? dropped[0] : dropped, kept, `${dropped.length} invalid or unsafe entr${dropped.length === 1 ? 'y' : 'ies'} omitted`);
    }
    return kept;
  };
  const equipment = listField('equipment');
  const goals = listField('goals');
  const prescriptions = normalizePrescriptions(plan?.prescriptions, days, report);
  const weekOverrides = normalizeWeekOverrides(plan?.weekOverrides, days, totalWeeks, report);
  let progressionStyle = null;
  if (plan?.progressionStyle !== undefined) {
    if (isProgressionStyle(plan.progressionStyle)) progressionStyle = plan.progressionStyle;
    else note(report, 'progressionStyle', plan.progressionStyle, null, 'unsupported progression style; omitted');
  }
  const progressionModel = stringField(report, 'progressionModel', plan, 'progressionModel', '');
  let prescriptionPlan = null;
  if (plan?.prescriptionPlan !== undefined) {
    const rawPlan = plan.prescriptionPlan;
    if (!isRecord(rawPlan) || rawPlan.version !== 2) {
      note(report, 'prescriptionPlan', rawPlan, null, 'unsupported structured plan; omitted');
    } else {
      const check = validateProgramPrescriptionPlan(rawPlan);
      if (!check.ok) {
        note(report, 'prescriptionPlan', rawPlan, null, 'invalid structured plan; omitted');
      } else {
        const normalized = normalizeProgramPrescriptionPlan(rawPlan, { idFactory: undefined });
        if (!normalized.ok) note(report, 'prescriptionPlan', rawPlan, null, 'invalid structured plan; omitted');
        else {
          // Portable plan files never carry personal training-max references:
          // another device resolves the athlete's own active TM for that scope.
          prescriptionPlan = JSON.parse(JSON.stringify(normalized.plan));
          for (const blocks of Object.values(prescriptionPlan.days || {})) {
            for (const block of Array.isArray(blocks) ? blocks : []) {
              delete block.trainingMaxId;
              for (const set of Array.isArray(block?.sets) ? block.sets : []) {
                delete set.trainingMaxId;
                if (isRecord(set.load)) delete set.load.trainingMaxId;
              }
            }
          }
          if (normalized.adjustments?.length) {
            note(report, 'prescriptionPlan', rawPlan, prescriptionPlan, `${normalized.adjustments.length} structured plan value${normalized.adjustments.length === 1 ? '' : 's'} normalized`);
          }
        }
      }
    }
  }
  let deloadRule = null;
  if (plan?.deloadRule !== undefined) {
    const rule = normalizeDeloadRule(plan.deloadRule);
    if (!rule) note(report, 'deloadRule', plan.deloadRule, null, 'invalid deload rule; omitted');
    else deloadRule = rule;
  }
  const rawDossier = plan?.dossier;
  if (rawDossier !== undefined && !isRecord(rawDossier)) {
    note(report, 'dossier', rawDossier, null, 'expected creator/focus/philosophy text; using defaults');
  } else if (isRecord(rawDossier)) {
    noteUnknownKeys(report, 'dossier', rawDossier, DOSSIER_KEYS);
  }
  const dossierSource = isRecord(rawDossier) ? rawDossier : {};
  const dossier = {
    creator: stringField(report, 'dossier.creator', dossierSource, 'creator', 'Imported'),
    focus: stringField(report, 'dossier.focus', dossierSource, 'focus', 'Imported plan'),
    philosophy: stringField(report, 'dossier.philosophy', dossierSource, 'philosophy', 'A plan imported into openHybrid.'),
  };
  return {
    name,
    totalWeeks,
    tagline,
    description,
    category,
    difficulty,
    equipment,
    goals,
    days,
    ...(Object.keys(prescriptions).length ? { prescriptions } : {}),
    ...(Object.keys(weekOverrides).length ? { weekOverrides } : {}),
    weeklyVolModifiers: normalizeWeeks(plan?.weeklyVolModifiers, totalWeeks, report),
    ...(progressionStyle ? { progressionStyle } : {}),
    progressionModel,
    ...(prescriptionPlan ? { prescriptionPlan } : {}),
    ...(deloadRule ? { deloadRule } : {}),
    dossier,
    ...(notes ? { notes } : {}),
  };
}

/** Build the portable file for one resolved program. */
export function buildPlanFile(program) {
  return {
    format: PLAN_FILE_FORMAT,
    version: PLAN_FILE_VERSION,
    exportedAt: new Date().toISOString(),
    plan: planContent(program),
  };
}

/**
 * Parse a v1 plan file (or bare exported plan object) and return the plan with
 * every normalization adjustment reported (original → used + reason).
 * @param {string} text
 */
export function inspectPlanFile(text) {
  let parsed;
  try { parsed = JSON.parse(String(text || '')); }
  catch { throw new Error('That file is not valid JSON.'); }
  if (!parsed || typeof parsed !== 'object') throw new Error('That file is not a plan.');
  if (parsed.format && parsed.format !== PLAN_FILE_FORMAT) throw new Error('That JSON is not an openHybrid plan.');
  if (typeof parsed.version === 'number' && parsed.version > PLAN_FILE_VERSION) {
    throw new Error('This plan was exported by a newer version of openHybrid. Update the app, then import it.');
  }
  if (parsed.version !== undefined && parsed.version !== null && parsed.version !== 1 && parsed.version !== PLAN_FILE_VERSION) {
    throw new Error('That plan file uses an unsupported version.');
  }
  const report = createReport();
  const envelope = isRecord(parsed) && parsed.plan && typeof parsed.plan === 'object' ? true : false;
  if (envelope) {
    for (const key of Object.keys(parsed)) {
      if (!ENVELOPE_KEYS.has(key)) note(report, `file.${key}`, parsed[key], null, 'unsupported field ignored');
    }
  }
  const planSource = envelope ? parsed.plan : parsed;
  const plan = planContent(planSource, report);
  return { plan, ...report.finish() };
}

/** Parse a .json plan file (or a bare exported plan object). */
export function parsePlanFile(text) {
  return inspectPlanFile(text).plan;
}

function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(',')}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalStringify(value[key])}`).join(',')}}`;
}

/** Stable content fingerprint for duplicate-import warnings (ignores ids/dates). */
export function planFingerprint(plan) {
  const canonical = canonicalStringify(planContent(plan));
  let hash = 2166136261;
  for (let index = 0; index < canonical.length; index += 1) {
    hash ^= canonical.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `plan-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Existing custom programs whose normalized plan content matches this plan.
 * @param {any} plan
 * @param {any[]} [programs]
 * @returns {Array<{id:string, name:string}>}
 */
export function findDuplicatePrograms(plan, programs = []) {
  let target;
  try { target = planFingerprint(plan); }
  catch { return []; }
  const matches = [];
  for (const program of Array.isArray(programs) ? programs : []) {
    let fingerprint;
    try { fingerprint = planFingerprint(program); }
    catch { continue; }
    if (fingerprint === target) matches.push({ id: String(program?.id || ''), name: String(program?.name || 'Untitled plan') });
  }
  return matches;
}

/** Render an adjustment value for the preview dialog. */
export function formatPlanReportValue(value) {
  if (value === null) return '(none)';
  if (value === undefined) return '(missing)';
  if (typeof value === 'string') return JSON.stringify(value);
  return String(value);
}

/**
 * Human-readable preview lines for the plan import confirmation.
 * @param {any} plan normalized plan
 * @param {{ adjustments?: any[], adjustmentCount?: number }} [report]
 * @param {Array<{id?:string,name?:string}>} [duplicates]
 */
export function planImportPreviewLines(plan, report = {}, duplicates = []) {
  const lines = [];
  const trainingDays = DAY_KEYS.filter((day) => {
    const entry = plan?.days?.[day];
    return (entry?.lifts?.length || 0) > 0 || (entry?.runs && !/^rest$/i.test(entry.runs));
  }).length;
  const weeks = Number(plan?.totalWeeks) || 1;
  lines.push(`${plan?.name || 'Plan'} · ${weeks} week${weeks === 1 ? '' : 's'} · ${trainingDays} training day${trainingDays === 1 ? '' : 's'}`);
  if (Array.isArray(duplicates) && duplicates.length) {
    const names = duplicates.map((item) => `"${item?.name || 'Untitled plan'}"`).join(', ');
    lines.push('');
    lines.push(
      `Duplicate warning: ${names} already ${duplicates.length === 1 ? 'matches' : 'match'} this plan content. `
      + 'Choose Import another copy to add a second copy, or Cancel to keep your plans unchanged.',
    );
  }
  const adjustments = Array.isArray(report?.adjustments) ? report.adjustments : [];
  const count = Math.max(Number(report?.adjustmentCount) || 0, adjustments.length);
  if (count > 0) {
    lines.push('');
    lines.push(`${count} normalization adjustment${count === 1 ? '' : 's'} will be applied:`);
    for (const item of adjustments.slice(0, PLAN_PREVIEW_ADJUSTMENT_LIMIT)) {
      lines.push(`• ${item.path}: ${formatPlanReportValue(item.original)} → ${formatPlanReportValue(item.used)} — ${item.reason}`);
    }
    const shown = Math.min(adjustments.length, PLAN_PREVIEW_ADJUSTMENT_LIMIT);
    if (count > shown) lines.push(`…and ${count - shown} more adjustment${count - shown === 1 ? '' : 's'} (total ${count}).`);
  } else {
    lines.push('');
    lines.push('No normalization changes are needed.');
  }
  lines.push('');
  lines.push('Nothing is saved until you confirm.');
  return lines;
}

/** Turn a parsed plan into a new editable custom program. */
export function createImportedProgram(plan, existingIds = []) {
  const ids = new Set(existingIds);
  let id;
  do {
    id = `prog_import_${Date.now().toString(36)}_${secureRandomSuffix(8)}`;
  } while (ids.has(id));
  return {
    ...plan,
    id,
    isPrimaryCustomization: false,
    sourceProgramId: null,
    importedAt: new Date().toISOString(),
  };
}

export function planFilename(program) {
  const safe = String(program?.name || 'openhybrid-plan')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'openhybrid-plan';
  return `${safe}.json`;
}
