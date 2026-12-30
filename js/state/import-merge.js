// @ts-check
// =============================================================================
// IMPORT MERGE (js/state/import-merge.js)
//
// Section 0 of the analytics program: an import used to be replace-only. This
// module adds the other half — MERGE — plus the one description of what a file
// contains that the preview, the result sheet and the error log all read.
//
// Principles, in order:
//
//   1. NEVER LOSE LOGGED TRAINING. Every rule below resolves a conflict toward
//      the copy that holds more real work. A preference may be overwritten by a
//      deliberate import; a completed set may not be silently discarded.
//   2. A DATE IS AN IDENTITY. Weigh-ins, measurements, photos and wellness
//      entries are keyed by their date. An imported reading for a date that
//      already exists is skipped, exactly like the CSV importers — the athlete's
//      own device keeps the reading it has.
//   3. AN ID IS AN IDENTITY. Programs, routines, folders, runs and sessions are
//      keyed by their stable id. A conflict keeps the copy with the newer
//      timestamp; with no timestamp at all the CURRENT copy wins, because a
//      merge must never be the way an older file overwrites today's data.
//   4. A DEFAULT IS NOT A CHOICE. On a fresh install every setting holds its
//      schema default. Imported settings fill in where the current value is a
//      default/empty value; a value the athlete actually chose always wins.
//   5. ACTIVATIONS DO NOT MIX. A numeric program week belongs to the active
//      program run. A numeric week from another run is filed as `arch:` history
//      instead of appearing in today's cockpit.
//
// The module is pure: no DOM, no storage, no state imports that mutate anything.
// `mergeStates` returns a NEW state object and a report; the caller decides
// whether to commit it.
// =============================================================================
import { mergeShareStudioPrefs } from '../share/studio-prefs.js';
import { isValidRoutine, isValidRoutineFolder } from './import-validate.js';
import {
  isHomePreviewDensity, isProgressStoryMetric, normalizeHomePreviewPreference, normalizeProgressRangeSelection,
  normalizeUi, normalizeDashboardUi, setHomePreviewDensity,
} from '../ui/customize.js';
import { MAX_STRENGTH_GOALS, normalizeStrengthGoalsField } from '../dashboard/persistence-contract.js';
import { isValidWorkingSet } from '../set-utils.js';
import { hasPerformedIndependentSide } from '../workout/set-calculator.js';
import { resolveExercise, sanitizeExerciseName } from '../exercises/catalog.js';
import { isCanonicalSex, normalizeSex } from '../profile/sex.js';
import { defaultGarminState, sanitizeGarminState } from '../health/garmin-model.js';
import { normalizeTrainingMaxes } from '../progression/training-max-store.js';
import { mergeMapPrefs } from '../map/map-preferences.js';

const DAY_KEYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

/** Day-keyed containers whose values are filled in, never replaced. */
const FILL_ONLY_DAY_MAPS = Object.freeze([
  'dates', 'notes', 'gymRpe', 'bodyWeight', 'gymStats', 'sessionStatus',
  'sessionSummary', 'liftMeta', 'liftOrder', 'runs',
]);

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const isDateKey = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Structured clone for plain JSON data (this state is JSON by contract). */
function clone(value) {
  if (value == null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(clone);
  const out = {};
  for (const [key, entry] of Object.entries(value)) out[key] = clone(entry);
  return out;
}

/** A fresh per-collection tally. */
function tally() {
  return { added: 0, updated: 0, skipped: 0 };
}

/** Merge one tally into another (used for the grand total). */
function addTally(into, from) {
  into.added += from.added;
  into.updated += from.updated;
  into.skipped += from.skipped;
  return into;
}

/**
 * True for a value that carries no athlete choice: absent, null, '', an empty
 * array/object, or a boolean/number that still equals its schema default.
 * @param {any} value
 */
function isDefaultish(value) {
  if (value == null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  if (isRecord(value)) return Object.keys(value).length === 0;
  return false;
}

/**
 * Count completed WORKING sets in a lift's set array for import summaries. Warm-ups and invalid rows (0 reps, a blank hold) are excluded by
 * the one shared predicate, so this agrees with volume, history and the recap.
 */
function completedSets(sets) {
  if (!Array.isArray(sets)) return 0;
  let count = 0;
  for (const set of sets) {
    if (isValidWorkingSet(set)) count += 1;
  }
  return count;
}

/** A partially completed independent set is performed work, not a replaceable draft.
 * Do not turn it into a full working set in import summaries.
 * @param {any} sets
 */
function hasPerformedWork(sets) {
  return Array.isArray(sets) && sets.some((set) => isValidWorkingSet(set)
    || hasPerformedIndependentSide(set));
}

/**
 * Does this week hold anything the athlete would miss? Used to decide whether a
 * numeric slot is empty (safe to adopt) or populated (never overwritten).
 * @param {any} week
 */
export function weekHasContent(week) {
  if (!isRecord(week)) return false;
  for (const day of Object.keys(week.lifts || {})) {
    const lifts = week.lifts[day];
    if (!isRecord(lifts)) continue;
    for (const sets of Object.values(lifts)) if (hasPerformedWork(sets)) return true;
  }
  if (Object.keys(week.runSessions || {}).some((day) => Array.isArray(week.runSessions[day]) && week.runSessions[day].length)) return true;
  if (Object.keys(week.runs || {}).length) return true;
  if (Object.keys(week.notes || {}).some((day) => String(week.notes[day] || '').trim())) return true;
  if (Object.keys(week.gymRpe || {}).length) return true;
  if (Object.keys(week.bodyWeight || {}).length) return true;
  if (Object.keys(week.sessionStatus || {}).length) return true;
  if (Object.keys(week.sessionSummary || {}).length) return true;
  if (Object.keys(week.gymStats || {}).some((day) => {
    const stats = week.gymStats[day];
    return isRecord(stats) ? Object.keys(stats).length > 0 : stats != null;
  })) return true;
  if (typeof week.recordingId === 'string' || typeof week.attachedRecordingId === 'string') return true;
  return false;
}

/**
 * Stable identity for a logged run session. Mirrors `findImportedRunSession`:
 * the activity's own start timestamp is the strongest identity, then the slot
 * sessionId, then a content signature so a legacy import cannot duplicate.
 * @param {any} run
 */
export function runSessionIdentity(run) {
  if (!isRecord(run)) return '';
  if (Number.isFinite(Number(run.startTs)) && Number(run.startTs) > 0) return `ts:${Number(run.startTs)}`;
  if (typeof run.sessionId === 'string' && run.sessionId) return `id:${run.sessionId}`;
  return `sig:${String(run.date || '')}|${String(run.dist || '')}|${String(run.time || '')}|${String(run.type || '')}`;
}

/**
 * Newest-wins between two copies of the same identified record. No timestamp on
 * either side means the CURRENT copy wins (rule 3): a merge is never a route for
 * an older file to overwrite today's data.
 * @param {any} current
 * @param {any} imported
 */
function importedIsNewer(current, imported) {
  const a = Number(current?.updatedAt ?? current?.updatedTs ?? 0) || 0;
  const b = Number(imported?.updatedAt ?? imported?.updatedTs ?? 0) || 0;
  return b > a;
}

/**
 * Merge imported `weeks` into current weeks.
 *
 * A week key that does not exist is added whole. A key that exists is merged
 * day by day: missing days are copied, a lift with no completed sets in the
 * current copy is replaced by one that has them, and run sessions are unioned by
 * identity. A numeric week from a DIFFERENT activation run is filed under
 * `arch:merge:<tag>:<n>` so it counts as history and never leaks into today's
 * cockpit.
 *
 * @param {Record<string, any>} currentWeeks
 * @param {Record<string, any>} importedWeeks
 * @param {string|null} targetActivation
 * @param {Record<string, ReturnType<typeof tally>>} counts
 * @param {Array<{kind:string,id:string,reason:string}>} dropped
 * @param {Array<{kind:string,id:string,reason:string}>} notes
 * @param {string} fileTag
 * @returns {Record<string, any>}
 */
function mergeWeeks(currentWeeks, importedWeeks, targetActivation, counts, dropped, notes, fileTag) {
  const out = { ...currentWeeks };

  for (const [key, importedWeek] of Object.entries(importedWeeks || {})) {
    if (!isRecord(importedWeek)) {
      dropped.push({ kind: 'week', id: key, reason: 'not an object' });
      continue;
    }
    const numeric = /^\d+$/.test(key);
    const weekActivation = typeof importedWeek.activationId === 'string' ? importedWeek.activationId : null;
    const foreign = numeric && weekActivation != null && targetActivation != null && weekActivation !== targetActivation;

    const existing = out[key];
    if (!isRecord(existing)) {
      if (foreign && weekHasContent(importedWeek)) {
        const archived = archiveKeyFor(out, key, importedWeek, fileTag);
        if (archived === null) { counts.weeks.skipped += 1; continue; }
        out[archived] = clone(importedWeek);
        counts.weeks.added += 1;
        notes.push({ kind: 'week', id: key, reason: `kept as history in ${archived} (different program run)` });
      } else {
        out[key] = clone(importedWeek);
        counts.weeks.added += 1;
      }
      continue;
    }

    if (foreign && weekHasContent(importedWeek)) {
      // File it under a key derived from the IMPORTED KEY, so the same file
      // always lands in the same place and a repeated merge is idempotent.
      const archived = archiveKeyFor(out, key, importedWeek, fileTag);
      if (archived === null) { counts.weeks.skipped += 1; continue; }
      out[archived] = clone(importedWeek);
      counts.weeks.added += 1;
      notes.push({ kind: 'week', id: key, reason: `kept as history in ${archived} (different program run)` });
      continue;
    }

    const merged = mergeWeek(existing, importedWeek, counts, dropped);
    if (merged !== existing) out[key] = merged;
  }
  return out;
}

/**
 * The deterministic archive slot for one imported numeric week.
 * `arch:merge:<file-tag>:<imported key>` when free, the same slot when it
 * already holds identical content (→ null, i.e. skip), and `-2`, `-3`… only
 * when a DIFFERENT run really did occupy that slot.
 */
function archiveKeyFor(out, importedKey, week, fileTag) {
  const base = `arch:merge:${fileTag}:${importedKey}`;
  if (!out[base]) return base;
  if (sameWeek(out[base], week)) return null;
  for (let suffix = 2; suffix < 100; suffix += 1) {
    const candidate = `${base}-${suffix}`;
    if (!out[candidate]) return candidate;
    if (sameWeek(out[candidate], week)) return null;
  }
  return null;
}

/** JSON equality for two week records (idempotency test, not a hot path). */
function sameWeek(a, b) {
  try { return JSON.stringify(a) === JSON.stringify(b); }
  catch { return false; }
}


/**
 * Merge the occurrence-keyed v24 session collections of one week. Local same-id
 * entities always win; imported new occurrences append. Snapshots/overrides/
 * contexts only travel with their owning occurrence in this week.
 */
function mergeWeekSessionMaps(current, imported, tallies, dropped) {
  const fields = ['sessions', 'sessionSnapshots', 'sessionOverrides', 'sessionContexts'];
  let changed = false;
  const out = {};
  const sessions = isRecord(current.sessions) ? { ...current.sessions } : {};
  const importedSessions = isRecord(imported.sessions) ? imported.sessions : {};
  let addedSessionIds = [];
  for (const [id, session] of Object.entries(importedSessions)) {
    if (!isRecord(session) || session.sessionOccurrenceId !== id) {
      dropped.push({ kind: 'session', id, reason: 'session key does not match sessionOccurrenceId' });
      continue;
    }
    if (Object.hasOwn(sessions, id)) {
      tallies.weeks.skipped += 1;
      continue;
    }
    sessions[id] = clone(session);
    addedSessionIds.push(id);
    changed = true;
  }
  if (changed) out.sessions = sessions;
  // Snapshots: add imported snapshot when its session exists locally (newly
  // added above or a local session missing a snapshot); never overwrite one.
  const snapshots = isRecord(current.sessionSnapshots) ? { ...current.sessionSnapshots }
    : (isRecord(imported.sessionSnapshots) && addedSessionIds.length ? {} : null);
  if (snapshots) {
    let snapChanged = false;
    for (const [id, snapshot] of Object.entries(isRecord(imported.sessionSnapshots) ? imported.sessionSnapshots : {})) {
      if (!Object.hasOwn(sessions, id) || Object.hasOwn(snapshots, id)) continue;
      if (!isRecord(snapshot) || snapshot.sessionOccurrenceId !== id) {
        dropped.push({ kind: 'snapshot', id, reason: 'snapshot has no matching session occurrence' });
        continue;
      }
      snapshots[id] = clone(snapshot);
      snapChanged = true;
      changed = true;
    }
    if (snapChanged || (isRecord(current.sessionSnapshots))) out.sessionSnapshots = snapshots;
  }
  const overrides = isRecord(current.sessionOverrides) ? { ...current.sessionOverrides } : {};
  let overrideChanged = false;
  for (const [id, list] of Object.entries(isRecord(imported.sessionOverrides) ? imported.sessionOverrides : {})) {
    const session = sessions[id];
    if (!session || session.status === 'finished' || !Array.isArray(list)) continue;
    const existing = Array.isArray(overrides[id]) ? [...overrides[id]] : [];
    const seen = new Set(existing.map((entry) => entry?.overrideId));
    for (const entry of list) {
      if (!isRecord(entry) || entry.sessionOccurrenceId !== id || seen.has(entry.overrideId)) continue;
      existing.push(clone(entry));
      seen.add(entry.overrideId);
      overrideChanged = true;
    }
    if (existing.length) overrides[id] = existing;
  }
  if (overrideChanged) { out.sessionOverrides = overrides; changed = true; }
  const contexts = isRecord(current.sessionContexts) ? { ...current.sessionContexts } : {};
  let ctxChanged = false;
  for (const [id, ctx] of Object.entries(isRecord(imported.sessionContexts) ? imported.sessionContexts : {})) {
    if (!Object.hasOwn(sessions, id) || !isRecord(ctx) || Object.hasOwn(contexts, id)) continue;
    contexts[id] = clone(ctx);
    ctxChanged = true;
  }
  if (ctxChanged) { out.sessionContexts = contexts; changed = true; }
  for (const field of fields) {
    if (out[field] == null) continue;
    if (current[field] == null && imported[field] == null) delete out[field];
  }
  return changed ? out : {};
}

function mergeTrainingMaxes(current, imported, counts, dropped) {
  const local = normalizeTrainingMaxes(current, { timestamp: 0 }).records;
  const incoming = normalizeTrainingMaxes(imported, { timestamp: 0 }).records;
  for (const item of normalizeTrainingMaxes(imported, { timestamp: 0 }).dropped) dropped.push(item);
  const out = [...local];
  const seen = new Map(out.map((record) => [record.trainingMaxId, JSON.stringify(record)]));
  for (const record of incoming) {
    if (seen.has(record.trainingMaxId)) {
      if (seen.get(record.trainingMaxId) === JSON.stringify(record)) counts.skipped += 1;
      else counts.skipped += 1; // local wins on same-id conflicts
      continue;
    }
    if (out.length >= 2000) { dropped.push({ kind: 'training-max', id: record.trainingMaxId, reason: 'training max limit reached' }); continue; }
    out.push(clone(record));
    seen.set(record.trainingMaxId, JSON.stringify(record));
    counts.added += 1;
  }
  return out;
}

/**
 * Merge one populated week into another. Returns the SAME object when nothing
 * changed, so the caller can count a skip without a deep comparison.
 * @param {any} current
 * @param {any} imported
 * @param {Record<string, ReturnType<typeof tally>>} tallies
 * @param {Array<{kind:string,id:string,reason:string}>} dropped
 */
function mergeWeek(current, imported, tallies, dropped) {
  const counts = tallies.weeks;
  let changed = false;
  const next = { ...current };

  for (const field of FILL_ONLY_DAY_MAPS) {
    const source = imported[field];
    if (!isRecord(source)) continue;
    const target = isRecord(next[field]) ? { ...next[field] } : {};
    let fieldChanged = false;
    for (const [day, value] of Object.entries(source)) {
      if (!DAY_KEYS.includes(day)) continue;
      if (field === 'runs') {
        if (!isDefaultish(target[day])) continue;
        if (isDefaultish(value)) continue;
        target[day] = clone(value);
        fieldChanged = true;
        continue;
      }
      if (!(day in target)) {
        target[day] = clone(value);
        fieldChanged = true;
        continue;
      }
      const mergeable = isRecord(target[day]) && isRecord(value);
      if (!mergeable) continue;
      for (const [k, v] of Object.entries(value)) {
        if (k in /** @type {any} */ (target[day])) continue;
        if (isDefaultish(v)) continue;
        /** @type {any} */ (target[day])[k] = clone(v);
        fieldChanged = true;
      }
      if (field === 'gymStats') {
        // `startedAt` is the one gym-stat field worth filling on its own.
        if (!/** @type {any} */ (target[day]).startedAt && value.startedAt) {
          /** @type {any} */ (target[day]).startedAt = value.startedAt;
          fieldChanged = true;
        }
      }
    }
    if (fieldChanged) { next[field] = target; changed = true; }
  }

  // ── Lifts: protect completed work. ────────────────────────────────────────
  if (isRecord(imported.lifts)) {
    const liftsTarget = isRecord(next.lifts) ? { ...next.lifts } : {};
    let liftsChanged = false;
    for (const [day, dayLifts] of Object.entries(imported.lifts)) {
      if (!DAY_KEYS.includes(day) || !isRecord(dayLifts)) continue;
      const dayTarget = isRecord(liftsTarget[day]) ? { ...liftsTarget[day] } : {};
      let dayChanged = false;
      for (const [lift, sets] of Object.entries(dayLifts)) {
        if (!Array.isArray(sets)) continue;
        const existing = dayTarget[lift];
        if (!Array.isArray(existing)) {
          if (sets.length) { dayTarget[lift] = clone(sets); dayChanged = true; }
          continue;
        }
        const have = hasPerformedWork(existing);
        const incoming = hasPerformedWork(sets);
        // Only a lift with NO performed work may be replaced by one that has it.
        if (!have && incoming) {
          dayTarget[lift] = clone(sets);
          dayChanged = true;
          counts.updated += 1;
        }
      }
      if (dayChanged) { liftsTarget[day] = dayTarget; liftsChanged = true; }
    }
    if (liftsChanged) { next.lifts = liftsTarget; changed = true; }
  }

  // ── Run sessions: union by identity. ──────────────────────────────────────
  if (isRecord(imported.runSessions)) {
    const target = isRecord(next.runSessions) ? { ...next.runSessions } : {};
    let sessionsChanged = false;
    for (const [day, sessions] of Object.entries(imported.runSessions)) {
      if (!DAY_KEYS.includes(day) || !Array.isArray(sessions)) continue;
      const existing = Array.isArray(target[day]) ? [...target[day]] : [];
      const seen = new Set(existing.map(runSessionIdentity));
      let addedHere = 0;
      for (const session of sessions) {
        if (!isRecord(session)) {
          dropped.push({ kind: 'run', id: `${day}`, reason: 'not an object' });
          continue;
        }
        const id = runSessionIdentity(session);
        if (seen.has(id)) { tallies.runSessions.skipped += 1; continue; }
        existing.push(clone(session));
        seen.add(id);
        addedHere += 1;
      }
      if (addedHere) {
        target[day] = existing;
        sessionsChanged = true;
        tallies.runSessions.added += addedHere;
      }
    }
    if (sessionsChanged) { next.runSessions = target; changed = true; }
  }

  // Week-level provenance, title and recording-link metadata fill gaps only:
  // a local session's own imported title/source/link is never overwritten by a
  // merged backup. Recording links whose recording is not part of the merged
  // state are ignored by readers; merging both sides preserves valid links.
  for (const field of ['sessionTitle', 'source', 'sourceActivityId', 'sessionId', 'activityType', 'activityClass', 'recordingId', 'attachedRecordingId']) {
    if (imported[field] == null) continue;
    if (next[field] == null || String(next[field]).trim() === '') {
      next[field] = clone(imported[field]);
      changed = true;
    }
  }
  // Occurrence-keyed v24 session collections travel only with their owning
  // session occurrence; local same-id entities win.
  const sessionMaps = mergeWeekSessionMaps(current, imported, tallies, dropped);
  for (const field of ['sessions', 'sessionSnapshots', 'sessionOverrides', 'sessionContexts']) {
    if (!(field in sessionMaps)) continue;
    if (JSON.stringify(next[field]) === JSON.stringify(sessionMaps[field])) continue;
    next[field] = sessionMaps[field];
    changed = true;
  }

  // A week-level activation stamp is identity, not content: keep the current one.
  if (imported.activationId != null && next.activationId == null) {
    next.activationId = imported.activationId;
    changed = true;
  }
  return changed ? next : current;
}

/**
 * Custom exercises are NAMES, not id-keyed records. Treating them as records
 * with `mergeById` silently dropped every imported name ("missing id") and
 * counted it against programs. Keep the athlete's current names exactly, and
 * add imported names only when they are non-empty, not already a catalogue
 * exercise and not a case-insensitive duplicate.
 * @param {any[]} current
 * @param {any[]} imported
 * @param {{ counts: ReturnType<typeof tally>, dropped: Array<{kind:string,id:string,reason:string}> }} ctx
 */
function mergeCustomExercises(current, imported, ctx) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(current) ? current : []) {
    const name = String(raw ?? '').trim();
    if (!name) continue;
    out.push(name);
    seen.add(name.toLowerCase());
  }
  for (const raw of Array.isArray(imported) ? imported : []) {
    if (typeof raw !== 'string') {
      ctx.dropped.push({ kind: 'exercise', id: String(raw ?? ''), reason: 'name is not text' });
      continue;
    }
    const name = sanitizeExerciseName(raw);
    if (!name) {
      ctx.dropped.push({ kind: 'exercise', id: String(raw ?? ''), reason: 'empty name' });
      continue;
    }
    if (resolveExercise(name)) { ctx.counts.skipped += 1; continue; }
    const key = name.toLowerCase();
    if (seen.has(key)) { ctx.counts.skipped += 1; continue; }
    seen.add(key);
    out.push(name);
    ctx.counts.added += 1;
  }
  return out;
}

/**
 * Merge two keyed collections by `id`, newest wins, current wins on a tie.
 * @param {any[]} current
 * @param {any[]} imported
 * @param {{ kind: string, counts: ReturnType<typeof tally>, dropped: Array<{kind:string,id:string,reason:string}> }} ctx
 */
function mergeById(current, imported, ctx) {
  const out = Array.isArray(current) ? [...current] : [];
  const index = new Map();
  out.forEach((item, i) => {
    if (isRecord(item) && typeof item.id === 'string') index.set(item.id, i);
  });
  for (const item of Array.isArray(imported) ? imported : []) {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id) {
      ctx.dropped.push({ kind: ctx.kind, id: String(item?.id || ''), reason: 'missing id' });
      continue;
    }
    const at = index.get(item.id);
    if (at == null) {
      out.push(clone(item));
      index.set(item.id, out.length - 1);
      ctx.counts.added += 1;
      continue;
    }
    if (importedIsNewer(out[at], item)) {
      out[at] = clone(item);
      ctx.counts.updated += 1;
    } else {
      ctx.counts.skipped += 1;
    }
  }
  return out;
}

/**
 * Merge two date-keyed collections. A date that exists is NEVER overwritten
 * (rule 2); a missing date is added.
 * @param {any[]} current
 * @param {any[]} imported
 * @param {{ kind: string, counts: ReturnType<typeof tally>, dropped: Array<{kind:string,id:string,reason:string}> }} ctx
 */
function mergeByDate(current, imported, ctx) {
  const out = Array.isArray(current) ? [...current] : [];
  const seen = new Set();
  for (const item of out) {
    if (isRecord(item) && isDateKey(item.date)) seen.add(item.date);
  }
  for (const item of Array.isArray(imported) ? imported : []) {
    if (!isRecord(item) || !isDateKey(item.date)) {
      ctx.dropped.push({ kind: ctx.kind, id: String(item?.date || ''), reason: 'no valid date' });
      continue;
    }
    if (seen.has(item.date)) { ctx.counts.skipped += 1; continue; }
    out.push(clone(item));
    seen.add(item.date);
    ctx.counts.added += 1;
  }
  out.sort((a, b) => String(a?.date || '').localeCompare(String(b?.date || '')));
  return out;
}

/**
 * Merge a keyed preference map. Every key the athlete already has wins unless it
 * still holds a default/empty value; imported keys fill the gaps.
 * @param {Record<string, any>} current
 * @param {Record<string, any>} imported
 * @param {ReturnType<typeof tally>} counts
 */
function mergePreferenceMap(current, imported, counts) {
  const out = isRecord(current) ? { ...current } : {};
  const source = isRecord(imported) ? imported : {};
  for (const [key, value] of Object.entries(source)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (!(key in out) || isDefaultish(out[key])) {
      if (out[key] === value) { counts.skipped += 1; continue; }
      out[key] = clone(value);
      counts.updated += 1;
      continue;
    }
    counts.skipped += 1;
  }
  return out;
}

/**
 * Merge settings one key at a time (rule 4).
 * @param {Record<string, any>} current
 * @param {Record<string, any>} imported
 * @param {ReturnType<typeof tally>} counts
 */
function mergeSettings(current, imported, counts, dropped) {
  const out = isRecord(current) ? { ...current } : {};
  for (const [key, value] of Object.entries(isRecord(imported) ? imported : {})) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const existing = out[key];
    if (key === 'map') {
      // Portable map presentation prefs merge field-by-field; explicit tile
      // consent is device-local and always keeps the current device's value.
      const merged = mergeMapPrefs(existing, value);
      if (!(key in out)) counts.added += 1;
      else if (JSON.stringify(existing) !== JSON.stringify(merged)) counts.updated += 1;
      else counts.skipped += 1;
      out[key] = merged;
      continue;
    }
    if (key === 'sex') {
      // A completed local choice always wins; a valid imported choice fills
      // an unresolved local profile; legacy/invalid values can never enter.
      const existingSex = isCanonicalSex(out[key]) ? out[key] : null;
      const importedSex = normalizeSex(value);
      if (existingSex) { counts.skipped += 1; continue; }
      if (importedSex) {
        if (key in out) counts.updated += 1; else counts.added += 1;
        out[key] = importedSex;
        continue;
      }
      if (!(key in out)) { out[key] = null; counts.added += 1; }
      else {
        if (out[key] !== null) out[key] = null;
        counts.skipped += 1;
      }
      continue;
    }
    if (key === 'shareStudio') {
      const omitted = [];
      const merged = mergeShareStudioPrefs(existing, value, omitted);
      for (const id of omitted) dropped.push({ kind: 'share preset', id, reason: 'preset capacity reached; local presets retained' });
      if (!(key in out)) counts.added += 1;
      else if (JSON.stringify(existing) !== JSON.stringify(merged)) counts.updated += 1;
      else counts.skipped += 1;
      out[key] = merged;
      continue;
    }
    if (!(key in out)) { out[key] = clone(value); counts.added += 1; continue; }
    if (isDefaultish(existing) && !isDefaultish(value)) {
      out[key] = clone(value);
      counts.updated += 1;
      continue;
    }
    counts.skipped += 1;
  }
  return out;
}

/**
 * Exercise preferences merge field by field within one exercise key: the
 * athlete's existing choices win, while additive fields from the file (for
 * example setup definitions or a progression preference) fill gaps instead of
 * being dropped because a note already exists. Setup definitions union by id.
 */
function mergeExercisePrefs(current, imported, counts) {
  const out = isRecord(current) ? { ...current } : {};
  const source = isRecord(imported) ? imported : {};
  for (const [key, value] of Object.entries(source)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (!(key in out) || isDefaultish(out[key])) {
      if (JSON.stringify(out[key]) === JSON.stringify(value)) { counts.skipped += 1; continue; }
      out[key] = clone(value);
      counts.updated += 1;
      continue;
    }
    if (!isRecord(out[key]) || !isRecord(value)) { counts.skipped += 1; continue; }
    const merged = { ...out[key] };
    let changed = false;
    for (const [field, incoming] of Object.entries(value)) {
      if (field === '__proto__' || field === 'constructor' || field === 'prototype') continue;
      if (field === 'setups' && Array.isArray(merged[field]) && Array.isArray(incoming)) {
        const existingIds = new Set(merged[field]
          .filter((setup) => isRecord(setup) && typeof setup.id === 'string')
          .map((setup) => setup.id));
        const additions = incoming.filter((setup) => isRecord(setup)
          && typeof setup.id === 'string' && setup.id && !existingIds.has(setup.id));
        if (additions.length) {
          merged[field] = [...merged[field], ...clone(additions)];
          changed = true;
        }
        continue;
      }
      if (!(field in merged) || isDefaultish(merged[field])) {
        if (JSON.stringify(merged[field]) === JSON.stringify(incoming)) continue;
        merged[field] = clone(incoming);
        changed = true;
      }
    }
    // An imported active setup can fill an unset local selection only when its
    // definition actually exists in the merged list.
    if (isDefaultish(merged.activeSetupId) && typeof value.activeSetupId === 'string'
      && !Array.isArray(merged.activeSetupId)
      && Array.isArray(merged.setups)
      && merged.setups.some((setup) => isRecord(setup) && setup.id === value.activeSetupId && setup.archived !== true)) {
      merged.activeSetupId = value.activeSetupId;
      changed = true;
    }
    if (changed) {
      out[key] = merged;
      counts.updated += 1;
    } else {
      counts.skipped += 1;
    }
  }
  return out;
}

/** Program library: bookmarks and completions union; ratings fill gaps. */
function mergeProgramLibrary(current, imported, counts) {
  const out = isRecord(current) ? { ...current } : {};
  const source = isRecord(imported) ? imported : {};
  const unionUnique = (a, b, identity) => {
    const list = Array.isArray(a) ? [...a] : [];
    const seen = new Set(list.map(identity));
    for (const item of Array.isArray(b) ? b : []) {
      const id = identity(item);
      if (!id || seen.has(id)) continue;
      list.push(clone(item));
      seen.add(id);
    }
    return list;
  };
  const bookmarks = unionUnique(out.bookmarks, source.bookmarks, (id) => String(id || ''));
  if (bookmarks.length !== (out.bookmarks || []).length) counts.updated += 1;
  out.bookmarks = bookmarks;
  const completions = unionUnique(out.completions, source.completions,
    (entry) => `${entry?.programId || ''}@${entry?.completedAt || ''}`);
  if (completions.length !== (out.completions || []).length) counts.updated += 1;
  out.completions = completions;
  const recentlyViewed = unionUnique(out.recentlyViewed, source.recentlyViewed,
    (entry) => String(entry?.programId || '')).slice(0, 20);
  out.recentlyViewed = recentlyViewed;
  out.personalRatings = mergePreferenceMap(out.personalRatings, source.personalRatings, tally());
  if (isDefaultish(out.activeFilters) && !isDefaultish(source.activeFilters)) out.activeFilters = clone(source.activeFilters);
  return out;
}

/** Fasting history unions by start time; the live session is never replaced. */
function mergeFasting(current, imported, counts) {
  const out = isRecord(current) ? { ...current } : {};
  const source = isRecord(imported) ? imported : {};
  const history = Array.isArray(out.history) ? [...out.history] : [];
  const seen = new Set(history.map((entry) => String(entry?.startTime || '')));
  for (const entry of Array.isArray(source.history) ? source.history : []) {
    const id = String(entry?.startTime || '');
    if (!id || seen.has(id)) { if (id) counts.skipped += 1; continue; }
    history.push(clone(entry));
    seen.add(id);
    counts.added += 1;
  }
  out.history = history;
  // An active fast on this device must not be replaced by the file's state.
  if (!out.active && isDefaultish(out.startTime) && source.active) {
    out.active = true;
    out.startTime = source.startTime || null;
  }
  if (isDefaultish(out.goal) && !isDefaultish(source.goal)) out.goal = source.goal;
  return out;
}

/** Custom workout titles: local names always win; imported names fill gaps. */
function mergeActivityTitles(current, imported, counts) {
  const out = isRecord(current) ? { ...current } : {};
  const source = isRecord(imported) ? imported : {};
  for (const [key, value] of Object.entries(source)) {
    if (!isRecord(value) || typeof value.title !== 'string' || !value.title.trim()) continue;
    if (Object.prototype.hasOwnProperty.call(out, key)) { counts.skipped += 1; continue; }
    out[key] = clone(value);
    counts.added += 1;
  }
  return out;
}

/** Recording summaries merge by deterministic id, preserving local links. */
function mergeActivityRecordings(current, imported, counts) {
  const out = isRecord(current) ? { ...current } : {};
  const source = isRecord(imported) ? imported : {};
  const linkFields = ['linkedActivityId', 'standaloneActivityId', 'attachedWeekKey', 'attachedDay', 'attachmentKind', 'supplementary', 'legacyEnriched', 'importedLegacyEnriched', 'provider'];
  for (const [key, incoming] of Object.entries(source)) {
    if (!isRecord(incoming) || incoming.id !== key) continue;
    const existing = out[key];
    if (!isRecord(existing)) {
      out[key] = clone(incoming);
      counts.added += 1;
      continue;
    }
    const existingTs = Number(existing.updatedAt) || 0;
    const incomingTs = Number(incoming.updatedAt) || 0;
    if (incomingTs <= existingTs) { counts.skipped += 1; continue; }
    const merged = { ...clone(incoming), ...Object.fromEntries(linkFields.map((field) => [field, existing[field] != null ? existing[field] : incoming[field]])) };
    merged.importedAt = existing.importedAt || incoming.importedAt;
    if (JSON.stringify(merged) === JSON.stringify(existing)) { counts.skipped += 1; continue; }
    out[key] = merged;
    counts.updated += 1;
  }
  return out;
}

/**
 * Merge an imported state into the current one.
 *
 * @param {any} current the live state (already at the current schema version)
 * @param {any} imported the migrated, validated import (current schema version)
 * @returns {{ state: any, report: {
 *   collections: Record<string, { added: number, updated: number, skipped: number }>,
 *   totals: { added: number, updated: number, skipped: number, failed: number },
 *   dropped: Array<{ kind: string, id: string, reason: string }>,
 *   notes: Array<{ kind: string, id: string, reason: string }>,
 *   activation: { adopted: boolean, activeActivationId: string|null, adoptedPlan?: boolean },
 * } }}
 */
export function mergeStates(current, imported) {
  const counts = {
    weeks: tally(), lifts: tally(), runSessions: tally(), bodyWeight: tally(),
    measurements: tally(), wellness: tally(), photos: tally(), programs: tally(),
    exercises: tally(), routines: tally(), folders: tally(), settings: tally(), preferences: tally(),
    programLibrary: tally(), fasting: tally(), activityTitles: tally(), activityRecordings: tally(),
    manualActivities: tally(), garmin: tally(), activations: tally(), trainingMaxes: tally(),
    strengthGoals: tally(),
  };
  /** @type {Array<{kind:string,id:string,reason:string}>} */
  const dropped = [];
  /** @type {Array<{kind:string,id:string,reason:string}>} */
  const notes = [];

  const currentHasContent = Object.values(isRecord(current?.weeks) ? current.weeks : {}).some(weekHasContent)
    || (Array.isArray(current?.bodyWeightLog) && current.bodyWeightLog.length > 0)
    || (Array.isArray(current?.bodyMeasurements) && current.bodyMeasurements.length > 0)
    || (Array.isArray(current?.wellnessLog) && current.wellnessLog.length > 0)
    || (Array.isArray(current?.progressPhotos) && current.progressPhotos.length > 0)
    || (Array.isArray(current?.customPrograms) && current.customPrograms.length > 0)
    || (Array.isArray(current?.customExercises) && current.customExercises.length > 0)
    || (Array.isArray(current?.routines) && current.routines.length > 0)
    || (Array.isArray(current?.manualActivities) && current.manualActivities.length > 0)
    || (isRecord(current?.activityRecordings) && Object.keys(current.activityRecordings).length > 0);
  // A brand-new profile can still carry the boot-seeded default program id,
  // activation and week scaffold. A full merge into that unclaimed profile
  // should adopt the file's plan position instead of attaching its training to
  // the empty default scaffold. A history-only projection omits activeProgramId
  // so it can never replace the local active program/current week.
  const localUnclaimed = current?.settings?.onboardingComplete !== true && !currentHasContent;
  const adoptPlanIdentity = localUnclaimed
    && typeof imported?.activeProgramId === 'string' && imported.activeProgramId.trim() !== '';
  const currentActivation = typeof current?.activeActivationId === 'string' && current.activeActivationId
    ? current.activeActivationId
    : null;
  const importedActivation = typeof imported?.activeActivationId === 'string' && imported.activeActivationId
    ? imported.activeActivationId
    : null;
  // A fresh device has no run identity of its own: adopt the file's, so its
  // numeric weeks belong to the activation they were stamped with.
  const adoptActivation = (!currentActivation && !!importedActivation) || (adoptPlanIdentity && !!importedActivation);
  const targetActivation = adoptActivation ? importedActivation : currentActivation;

  const state = { ...current };

  const fileTag = (importedActivation || 'file').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || 'file';
  const currentWeeks = adoptPlanIdentity
    ? Object.fromEntries(Object.entries(isRecord(current?.weeks) ? current.weeks : {}).filter(([, week]) => weekHasContent(week)))
    : (isRecord(current?.weeks) ? current.weeks : {});
  state.weeks = mergeWeeks(
    currentWeeks,
    isRecord(imported?.weeks) ? imported.weeks : {},
    targetActivation,
    counts,
    dropped,
    notes,
    fileTag,
  );
  if (Array.isArray(current?.activations) || Array.isArray(imported?.activations)) {
    state.activations = mergeById(current?.activations, imported?.activations,
      { kind: 'activation', counts: counts.activations, dropped });
  }

  state.bodyWeightLog = mergeByDate(current?.bodyWeightLog, imported?.bodyWeightLog,
    { kind: 'bodyWeight', counts: counts.bodyWeight, dropped });
  state.bodyMeasurements = mergeByDate(current?.bodyMeasurements, imported?.bodyMeasurements,
    { kind: 'measurements', counts: counts.measurements, dropped });
  state.wellnessLog = mergeByDate(current?.wellnessLog, imported?.wellnessLog,
    { kind: 'wellness', counts: counts.wellness, dropped });
  // Photos are metadata only (bytes live in IndexedDB). The id IS the date; a
  // record that disagrees with itself was already dropped by the sanitizer.
  state.progressPhotos = mergeByDate(current?.progressPhotos, imported?.progressPhotos,
    { kind: 'photo', counts: counts.photos, dropped });

  state.customPrograms = mergeById(current?.customPrograms, imported?.customPrograms,
    { kind: 'program', counts: counts.programs, dropped });
  state.customExercises = mergeCustomExercises(current?.customExercises, imported?.customExercises,
    { counts: counts.exercises, dropped });

  const routineCtx = { kind: 'routine', counts: counts.routines, dropped };
  state.routines = mergeById(
    (Array.isArray(current?.routines) ? current.routines : []).filter(isValidRoutine),
    (Array.isArray(imported?.routines) ? imported.routines : []).filter((routine) => {
      if (isValidRoutine(routine)) return true;
      dropped.push({ kind: 'routine', id: String(routine?.id || ''), reason: 'invalid routine shape' });
      return false;
    }),
    routineCtx,
  );
  state.libraryFolders = mergeById(
    (Array.isArray(current?.libraryFolders) ? current.libraryFolders : []).filter(isValidRoutineFolder),
    (Array.isArray(imported?.libraryFolders) ? imported.libraryFolders : []).filter((folder) => {
      if (isValidRoutineFolder(folder)) return true;
      dropped.push({ kind: 'folder', id: String(folder?.id || ''), reason: 'invalid folder shape' });
      return false;
    }),
    { kind: 'folder', counts: counts.folders, dropped },
  );

  // Week schedule: a move is a current-week action; imported moves fill gaps
  // rather than rewriting a day the athlete already moved here.
  if (isRecord(imported?.weekSchedule)) {
    const schedule = isRecord(current?.weekSchedule) ? { ...current.weekSchedule } : {};
    for (const [week, moves] of Object.entries(imported.weekSchedule)) {
      if (!isDateKey(week) || !isRecord(moves)) continue;
      const existing = isRecord(schedule[week]) ? { ...schedule[week] } : {};
      for (const [day, date] of Object.entries(moves)) {
        if (!DAY_KEYS.includes(day) || !isDateKey(date)) continue;
        if (day in existing) continue;
        existing[day] = date;
      }
      if (Object.keys(existing).length) schedule[week] = existing;
    }
    state.weekSchedule = schedule;
  }
  // Additive Plans 3.0 maps: fill missing entries from the import, never
  // overwrite the local device's existing scheduling/versioning records.
  if (isRecord(imported?.weekScheduleMeta)) {
    const meta = isRecord(current?.weekScheduleMeta) ? JSON.parse(JSON.stringify(current.weekScheduleMeta)) : {};
    for (const [week, days] of Object.entries(imported.weekScheduleMeta)) {
      if (!isDateKey(week) || !isRecord(days)) continue;
      const existing = isRecord(meta[week]) ? meta[week] : {};
      for (const [day, entry] of Object.entries(days)) {
        if (!DAY_KEYS.includes(day) || !isRecord(entry) || day in existing) continue;
        existing[day] = { ...entry };
      }
      if (Object.keys(existing).length) meta[week] = existing;
    }
    state.weekScheduleMeta = meta;
  }
  if (isRecord(imported?.weekScheduleExtras)) {
    const extras = isRecord(current?.weekScheduleExtras) ? JSON.parse(JSON.stringify(current.weekScheduleExtras)) : {};
    for (const [week, list] of Object.entries(imported.weekScheduleExtras)) {
      if (!isDateKey(week) || !Array.isArray(list)) continue;
      const existing = Array.isArray(extras[week]) ? extras[week] : [];
      const ids = new Set(existing.map((entry) => entry?.id));
      for (const entry of list) {
        if (!isRecord(entry) || !entry.id || ids.has(entry.id)) continue;
        existing.push({ ...entry });
        ids.add(entry.id);
      }
      if (existing.length) extras[week] = existing;
    }
    state.weekScheduleExtras = extras;
  }
  if (isRecord(imported?.planRevisions)) {
    const revisions = isRecord(current?.planRevisions) ? JSON.parse(JSON.stringify(current.planRevisions)) : {};
    for (const [programId, list] of Object.entries(imported.planRevisions)) {
      if (!Array.isArray(list)) continue;
      const existing = Array.isArray(revisions[programId]) ? revisions[programId] : [];
      const ids = new Set(existing.map((entry) => entry?.id));
      for (const entry of list) {
        if (!isRecord(entry) || !entry.id || ids.has(entry.id)) continue;
        existing.push(JSON.parse(JSON.stringify(entry)));
        ids.add(entry.id);
      }
      revisions[programId] = existing.slice(-20);
    }
    state.planRevisions = revisions;
  }

  // Preferences are keyed maps, merged one entry at a time.
  const currentSettings = isRecord(current?.settings) ? current.settings : {};
  if (isRecord(imported?.settings)) {
    state.settings = mergeSettings(currentSettings, imported.settings, counts.settings, dropped);
    // Dashboard/presentation preferences are device-local: merge keeps the
    // current device's validated object and never adopts the incoming one.
    const localDashboard = normalizeDashboardUi(currentSettings?.ui?.dashboard);
    if (isRecord(state.settings.ui)) {
      if (localDashboard) state.settings.ui = { ...state.settings.ui, dashboard: localDashboard };
      else {
        const { dashboard: _ignoredDashboard, ...restUi } = state.settings.ui;
        state.settings.ui = restUi;
      }
    }
    for (const key of ['exercisePrefs', 'favouriteExercises', 'restOverrides', 'musclePriorities', 'equipmentProfiles']) {
      if (!(key in imported.settings)) continue;
      const merged = key === 'exercisePrefs'
        ? mergeExercisePrefs(currentSettings[key], imported.settings[key], counts.preferences)
        : Array.isArray(imported.settings[key])
          ? mergeById(currentSettings[key], imported.settings[key], { kind: key, counts: counts.preferences, dropped })
          : mergePreferenceMap(currentSettings[key], imported.settings[key], counts.preferences);
      /** @type {any} */ (state.settings)[key] = merged;
    }

    // The UI object keeps its existing merge rule. A valid explicit density
    // is the one nested choice that can fill an unset local value.
    if (state.settings.ui) state.settings.ui = normalizeHomePreviewPreference(state.settings.ui);
    const importedDensity = imported.settings.ui?.home?.previewDensity;
    if (!isHomePreviewDensity(state.settings.ui?.home?.previewDensity) && isHomePreviewDensity(importedDensity)) {
      setHomePreviewDensity(state.settings, importedDensity);
      counts.settings.updated += 1;
    }
    // The Progress overview metric is another additive explicit choice: a valid
    // imported value fills an unset local one but never overwrites a local pick.
    const importedStoryMetric = imported.settings.ui?.progress?.storyMetric;
    if (!isProgressStoryMetric(state.settings.ui?.progress?.storyMetric) && isProgressStoryMetric(importedStoryMetric)) {
      const ui = normalizeUi(state.settings.ui);
      ui.progress.storyMetric = importedStoryMetric;
      state.settings.ui = ui;
      counts.settings.updated += 1;
    }
    // The last selected Progress range (standard or custom dates) is additive:
    // a valid imported choice fills an unset local one; an explicit local pick
    // wins so merging a backup never rewrites what the athlete is looking at.
    const rawLocalRange = state.settings.ui?.progress?.range;
    const localRange = normalizeProgressRangeSelection(rawLocalRange);
    const importedRange = normalizeProgressRangeSelection(imported.settings.ui?.progress?.range);
    if (!localRange && importedRange) {
      const ui = normalizeUi(state.settings.ui);
      ui.progress.range = importedRange;
      state.settings.ui = ui;
      counts.settings.updated += 1;
    } else if (localRange && JSON.stringify(rawLocalRange) !== JSON.stringify(localRange)) {
      const ui = normalizeUi(state.settings.ui);
      ui.progress.range = localRange;
      state.settings.ui = ui;
    }
  }
  state.prGoals = mergePreferenceMap(current?.prGoals, imported?.prGoals, counts.preferences);
  // Additive strength goals are keyed by stable id: the local definition wins
  // an id conflict and unique incoming goals append up to the contract limit.
  {
    const localField = normalizeStrengthGoalsField(current);
    for (const entry of localField.quarantined) dropped.push({ kind: 'strength-goal', id: String(entry.id || ''), reason: `invalid local strength goal: ${entry.reason}` });
    const incomingField = normalizeStrengthGoalsField(imported);
    for (const entry of incomingField.quarantined) {
      dropped.push({ kind: 'strength-goal', id: String(entry.id || ''), reason: `invalid imported strength goal: ${entry.reason}` });
      counts.strengthGoals.skipped += 1;
    }
    const mergedGoals = [...localField.goals];
    const goalIds = new Set(mergedGoals.map((goal) => goal.id));
    const goalIdentities = new Map(mergedGoals.map((goal) => [
      [goal.exercise, goal.type, goal.type === 'actual' ? goal.reps : '', Number(goal.weightKg).toFixed(2)].join('|'),
      goal.id,
    ]));
    for (const goal of incomingField.goals) {
      if (goalIds.has(goal.id)) {
        counts.strengthGoals.skipped += 1;
        const existing = mergedGoals.find((item) => item.id === goal.id);
        if (!existing || JSON.stringify(existing) !== JSON.stringify(goal)) {
          dropped.push({ kind: 'strength-goal', id: goal.id, reason: 'strength goal id conflict; local preserved' });
        }
        continue;
      }
      const identity = [goal.exercise, goal.type, goal.type === 'actual' ? goal.reps : '', Number(goal.weightKg).toFixed(2)].join('|');
      if (goalIdentities.has(identity)) {
        counts.strengthGoals.skipped += 1;
        dropped.push({ kind: 'strength-goal', id: goal.id, reason: `strength goal identity collision with ${goalIdentities.get(identity)}; local preserved` });
        continue;
      }
      if (mergedGoals.length >= MAX_STRENGTH_GOALS) { counts.strengthGoals.skipped += 1; dropped.push({ kind: 'strength-goal', id: goal.id, reason: 'strength goal capacity reached' }); continue; }
      goalIds.add(goal.id);
      goalIdentities.set(identity, goal.id);
      mergedGoals.push(goal);
      counts.strengthGoals.added += 1;
    }
    state.strengthGoals = mergedGoals;
  }
  state.programLibrary = mergeProgramLibrary(current?.programLibrary, imported?.programLibrary, counts.programLibrary);
  state.fastingSession = mergeFasting(current?.fastingSession, imported?.fastingSession, counts.fasting);
  state.activityTitles = mergeActivityTitles(current?.activityTitles, imported?.activityTitles, counts.activityTitles);
  state.activityRecordings = mergeActivityRecordings(current?.activityRecordings, imported?.activityRecordings, counts.activityRecordings);
  state.activityTypeOverrides = isRecord(current?.activityTypeOverrides) ? current.activityTypeOverrides : {};
  // Manual activities are keyed by stable id; fill missing entries from the import.
  {
    const local = Array.isArray(current?.manualActivities) ? clone(current.manualActivities) : [];
    const ids = new Set(local.map((item) => item?.id));
    for (const item of Array.isArray(imported?.manualActivities) ? imported.manualActivities : []) {
      if (!isRecord(item) || !item.id) continue;
      if (ids.has(item.id)) { counts.manualActivities.skipped += 1; continue; }
      local.push(clone(item));
      ids.add(item.id);
      counts.manualActivities.added += 1;
    }
    state.manualActivities = local;
  }
  {
    const links = isRecord(current?.plannedActivityLinks) ? clone(current.plannedActivityLinks) : {};
    for (const [key, value] of Object.entries(isRecord(imported?.plannedActivityLinks) ? imported.plannedActivityLinks : {})) {
      if (!(key in links) && isRecord(value)) links[key] = clone(value);
    }
    state.plannedActivityLinks = links;
  }

  state.trainingMaxes = mergeTrainingMaxes(current?.trainingMaxes, imported?.trainingMaxes, counts.trainingMaxes, dropped);

  // Health Connect is a DEVICE grant. A file must never claim a connection it
  // does not have on this phone.
  if (isRecord(current?.healthConnect)) state.healthConnect = current.healthConnect;

  // Garmin Personal API credentials and connection state are DEVICE-only. A
  // merge keeps the current connection and fills missing daily summaries /
  // provider activity metadata from the file (local readings win on a shared
  // date). The sanitized imported slice never carries a key or token.
  const localGarmin = sanitizeGarminState(current?.garmin || defaultGarminState(), { preserveConnection: true });
  const importedGarmin = sanitizeGarminState(imported?.garmin || defaultGarminState());
  for (const [date, fields] of Object.entries(importedGarmin.daily)) {
    if (localGarmin.daily[date]) {
      counts.garmin.skipped += 1;
      continue;
    }
    localGarmin.daily[date] = clone(fields);
    counts.garmin.added += 1;
  }
  for (const [id, entry] of Object.entries(importedGarmin.activities)) {
    if (localGarmin.activities[id]) {
      counts.garmin.skipped += 1;
      continue;
    }
    localGarmin.activities[id] = clone(entry);
    counts.garmin.added += 1;
  }
  state.garmin = sanitizeGarminState(localGarmin, { preserveConnection: true });

  // Scalars: the athlete's current program position is never moved by a merge.
  for (const key of ['thresholdPaceSeconds', 'weekStartedAt', 'deloadApplied', '_deloadDismissedWeek']) {
    if (isDefaultish(state[key]) && !isDefaultish(imported?.[key])) state[key] = imported[key];
  }
  if (adoptActivation) state.activeActivationId = targetActivation;
  if (adoptPlanIdentity) {
    state.activeProgramId = imported.activeProgramId;
    if (imported.currentWeek != null) state.currentWeek = String(imported.currentWeek);
    if (typeof imported.weekStartedAt === 'string' && imported.weekStartedAt) state.weekStartedAt = imported.weekStartedAt;
  } else if (isDefaultish(current?.activeProgramId) && !isDefaultish(imported?.activeProgramId)) {
    state.activeProgramId = imported.activeProgramId;
  }
  // schemaVersion is already current on both sides (migrateState ran first).
  state.schemaVersion = current?.schemaVersion;

  /** @type {Record<string, { added: number, updated: number, skipped: number }>} */
  const collections = {};
  const totals = { added: 0, updated: 0, skipped: 0, failed: dropped.length };
  for (const [name, value] of Object.entries(counts)) {
    if (!value.added && !value.updated && !value.skipped) continue;
    collections[name] = { ...value };
    addTally(totals, value);
  }

  return {
    state,
    report: {
      collections,
      totals,
      dropped,
      notes,
      activation: { adopted: adoptActivation, activeActivationId: targetActivation, adoptedPlan: adoptPlanIdentity },
    },
  };
}

/**
 * Everything the preview sheet, the result sheet and the error log need to know
 * about ONE parsed file. Reads only; never mutates.
 *
 * @param {any} state a migrated state (or the raw state of a legacy file)
 * @param {{ schemaVersion?: number, appVersion?: string, exportedAt?: string, formatVersion?: number }} [meta]
 */
export function describeImport(state, meta = {}) {
  const weeks = isRecord(state?.weeks) ? state.weeks : {};
  let loggedDays = 0;
  let runs = 0;
  let sets = 0;
  let exercises = 0;
  let earliest = '';
  let latest = '';
  const liftNames = new Set();

  const noteDate = (value) => {
    if (!isDateKey(value)) return;
    if (!earliest || value < earliest) earliest = value;
    if (!latest || value > latest) latest = value;
  };

  for (const week of Object.values(weeks)) {
    if (!isRecord(week)) continue;
    for (const day of DAY_KEYS) {
      const date = week.dates?.[day];
      noteDate(date);
      let dayHasWork = false;
      const dayLifts = week.lifts?.[day];
      if (isRecord(dayLifts)) {
        for (const [lift, list] of Object.entries(dayLifts)) {
          if (!Array.isArray(list)) continue;
          const done = completedSets(list);
          if (!done && !hasPerformedWork(list)) continue;
          dayHasWork = true;
          sets += done;
          if (!liftNames.has(lift)) { liftNames.add(lift); exercises += 1; }
        }
      }
      const sessions = Array.isArray(week.runSessions?.[day]) ? week.runSessions[day] : [];
      if (sessions.length) { runs += sessions.length; dayHasWork = true; }
      else if (isRecord(week.runs?.[day]) && Object.keys(week.runs[day]).length) { runs += 1; dayHasWork = true; }
      if (!dayHasWork) {
        dayHasWork = !!String(week.notes?.[day] || '').trim()
          || !!String(week.gymRpe?.[day] || '').trim()
          || isRecord(week.sessionSummary?.[day])
          || isRecord(week.gymStats?.[day]);
      }
      if (dayHasWork) loggedDays += 1;
    }
  }

  for (const entry of Array.isArray(state?.bodyWeightLog) ? state.bodyWeightLog : []) noteDate(entry?.date);
  for (const entry of Array.isArray(state?.bodyMeasurements) ? state.bodyMeasurements : []) noteDate(entry?.date);
  for (const entry of Array.isArray(state?.wellnessLog) ? state.wellnessLog : []) noteDate(entry?.date);
  for (const entry of Array.isArray(state?.progressPhotos) ? state.progressPhotos : []) noteDate(entry?.date);

  return {
    weeks: Object.keys(weeks).length,
    loggedDays,
    runs,
    sets,
    exercises,
    programs: Array.isArray(state?.customPrograms) ? state.customPrograms.length : 0,
    routines: Array.isArray(state?.routines) ? state.routines.length : 0,
    folders: Array.isArray(state?.libraryFolders) ? state.libraryFolders.length : 0,
    bodyWeights: Array.isArray(state?.bodyWeightLog) ? state.bodyWeightLog.length : 0,
    measurements: Array.isArray(state?.bodyMeasurements) ? state.bodyMeasurements.length : 0,
    wellness: Array.isArray(state?.wellnessLog) ? state.wellnessLog.length : 0,
    photos: Array.isArray(state?.progressPhotos) ? state.progressPhotos.length : 0,
    dateRange: { from: earliest || null, to: latest || null },
    schemaVersion: Number.isInteger(meta.schemaVersion)
      ? meta.schemaVersion
      : (Number.isInteger(state?.schemaVersion) ? state.schemaVersion : 0),
    appVersion: meta.appVersion || null,
    exportedAt: meta.exportedAt || null,
    formatVersion: meta.formatVersion || null,
  };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * Fold the sanitizer's per-record drops into a merge report. Validation repairs
 * a file record by record (a malformed routine is dropped, a photograph whose id
 * disagrees with its date is unusable), and those are exactly the rows the result
 * sheet must count as failed and the error log must list.
 *
 * @param {any} report
 * @param {Array<{kind:string,id:string,reason:string,count?:number}>} extra
 */
export function withImportDrops(report, extra) {
  const list = Array.isArray(extra) ? extra.filter(Boolean) : [];
  if (!list.length) return report;
  const failed = list.reduce((sum, entry) => {
    const count = Number(entry.count);
    return sum + (Number.isInteger(count) && count > 0 ? count : 1);
  }, 0);
  return {
    ...report,
    dropped: [...list, ...(Array.isArray(report?.dropped) ? report.dropped : [])],
    totals: {
      ...(report?.totals || { added: 0, updated: 0, skipped: 0 }),
      failed: (Number(report?.totals?.failed) || 0) + failed,
    },
  };
}

/**
 * How many records a state holds, by the same identities `mergeStates` uses.
 * Replace mode reports this as its "added" total, so the two modes speak the
 * same language instead of one saying "42 records" and the other "7 weeks".
 * @param {any} state
 */
export function countStateRecords(state) {
  let runs = 0;
  for (const week of Object.values(isRecord(state?.weeks) ? state.weeks : {})) {
    if (!isRecord(week)) continue;
    for (const day of DAY_KEYS) {
      const sessions = week.runSessions?.[day];
      if (Array.isArray(sessions)) runs += sessions.length;
      else if (isRecord(week.runs?.[day]) && Object.keys(week.runs[day]).length) runs += 1;
    }
  }
  const weeks = Object.values(isRecord(state?.weeks) ? state.weeks : {}).filter(weekHasContent).length;
  return {
    weeks,
    runs,
    bodyWeight: Array.isArray(state?.bodyWeightLog) ? state.bodyWeightLog.length : 0,
    measurements: Array.isArray(state?.bodyMeasurements) ? state.bodyMeasurements.length : 0,
    wellness: Array.isArray(state?.wellnessLog) ? state.wellnessLog.length : 0,
    photos: Array.isArray(state?.progressPhotos) ? state.progressPhotos.length : 0,
    programs: Array.isArray(state?.customPrograms) ? state.customPrograms.length : 0,
    exercises: Array.isArray(state?.customExercises) ? state.customExercises.length : 0,
    routines: Array.isArray(state?.routines) ? state.routines.length : 0,
    folders: Array.isArray(state?.libraryFolders) ? state.libraryFolders.length : 0,
    manualActivities: Array.isArray(state?.manualActivities) ? state.manualActivities.length : 0,
  };
}

/**
 * The report shape for a REPLACE. There is no per-record conflict to resolve:
 * every record in the file is adopted, so `added` is that file's record count.
 * @param {any} state
 */
export function replacementReport(state) {
  const counts = countStateRecords(state);
  const collections = {};
  let added = 0;
  for (const [name, value] of Object.entries(counts)) {
    if (!value) continue;
    collections[name] = { added: value, updated: 0, skipped: 0 };
    added += value;
  }
  return {
    collections,
    totals: { added, updated: 0, skipped: 0, failed: 0 },
    dropped: [],
    activation: { adopted: true, activeActivationId: state?.activeActivationId || null },
  };
}

/**
 * The preview body: one line per fact, in the order the athlete scans them.
 * @param {ReturnType<typeof describeImport>} shape
 * @param {{ fileName?: string, fileSize?: number, unit?: 'kg'|'lbs' }} [file]
 */
export function importPreviewLines(shape, file = {}) {
  const lines = [];
  if (file.fileName) {
    const size = Number(file.fileSize) > 0
      ? ` · ${Math.max(1, Math.round(Number(file.fileSize) / 1024)).toLocaleString('en-AU')} KB`
      : '';
    lines.push(`${file.fileName}${size}`);
  }
  const range = shape.dateRange?.from && shape.dateRange?.to
    ? `${shape.dateRange.from} → ${shape.dateRange.to}`
    : 'no dated training';
  lines.push(`${plural(shape.loggedDays, 'logged day', 'logged days')} · ${plural(shape.sets, 'set', 'sets')} · ${plural(shape.exercises, 'exercise', 'exercises')}`);
  lines.push(`${plural(shape.runs, 'run', 'runs')} · ${plural(shape.weeks, 'week', 'weeks')} · ${range}`);
  lines.push(`${plural(shape.programs, 'custom program', 'custom programs')} · ${plural(shape.routines, 'routine', 'routines')} · ${plural(shape.folders, 'folder', 'folders')}`);
  lines.push(`${plural(shape.bodyWeights, 'weigh-in', 'weigh-ins')} · ${plural(shape.measurements, 'measurement date', 'measurement dates')} · ${plural(shape.photos, 'photo', 'photos')}`);
  const meta = [];
  if (shape.exportedAt) {
    const day = String(shape.exportedAt).slice(0, 10);
    meta.push(`exported ${day}`);
  }
  meta.push(`schema v${shape.schemaVersion}`);
  if (shape.appVersion) meta.push(`app ${shape.appVersion}`);
  lines.push(meta.join(' · '));
  return lines;
}

/**
 * The result body: what actually changed.
 * @param {{ totals: { added:number, updated:number, skipped:number, failed:number }, dropped: Array<any> }} report
 */
export function importResultLines(report) {
  const t = report?.totals || { added: 0, updated: 0, skipped: 0, failed: 0 };
  const lines = [
    `${plural(t.added, 'record added', 'records added')} · ${plural(t.updated, 'updated', 'updated')}`,
    `${plural(t.skipped, 'already present', 'already present')} · ${plural(t.failed, 'record could not be read or needed repair', 'records could not be read or needed repair')}`,
  ];
  if (t.added === 0 && t.updated === 0) {
    lines.push('Nothing changed — this file is already in your data.');
  }
  return lines;
}

/**
 * A downloadable plain-text error log. Empty string when nothing failed.
 * @param {{ dropped: Array<{ kind:string,id:string,reason:string,count?:number }> }} report
 * @param {{ fileName?: string, at?: string }} [meta]
 */
export function buildImportErrorLog(report, meta = {}) {
  const dropped = Array.isArray(report?.dropped) ? report.dropped : [];
  if (!dropped.length) return '';
  const count = dropped.reduce((sum, entry) => {
    const entryCount = Number(entry.count);
    return sum + (Number.isInteger(entryCount) && entryCount > 0 ? entryCount : 1);
  }, 0);
  const header = [
    '# openHybrid import log',
    `# date: ${meta.at || new Date().toISOString()}`,
    meta.fileName ? `# file: ${meta.fileName}` : '',
    `# records not applied or repaired: ${count}`,
    'kind,id,reason',
  ].filter(Boolean);
  const rows = dropped.map((entry) => [
    entry.kind,
    entry.id,
    Number(entry.count) > 1 ? `${entry.reason} (${entry.count} records)` : entry.reason,
  ]
    .map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(','));
  return `${header.join('\n')}\n${rows.join('\n')}\n`;
}
