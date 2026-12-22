// @ts-check
// =============================================================================
// EXERCISE SETUP PROFILES (js/workout/exercise-setups.js)
//
// Optional per-exercise setup contexts (for example commercial gym vs home
// dumbbells, or two cable stacks). Definitions live beside the exercise's other
// durable preferences in `settings.exercisePrefs[key]`:
//
//   setups: [{ id, name, incrementKg?, ladder?: { kg: number[], lb: number[] },
//              archived?: boolean }]
//   activeSetupId: string | null
//
// Completed sets are stamped with the active setupId at completion time and are
// never rewritten afterwards. Legacy sets have no setupId; they remain usable
// as the "no setup" bucket and are never assigned a setup they did not record.
// Removing a setup archives its definition so historical labels still resolve
// without offering it for new sets.
// =============================================================================
import { normalizeWeightList } from '../equipment-profiles.js';
import { normalizeEffortTarget } from './adaptive-progression.js';
import { isProgressionStyle } from '../programs/progression-style.js';
import { getExercisePrefs, setExercisePref } from './exercise-prefs.js';
import { isSetupId, readSetupId } from './setup-id.js';
import { secureRandomSuffix } from '../util/secure-id.js';
import { validLoadModelFields } from './set-conventions.js';

export const MAX_EXERCISE_SETUPS = 8;
// Removed setups are soft-archived so completed-set stamps keep resolving.
// Archived definitions do not count against the active limit, but storage
// stays bounded so a repeated add/remove cycle cannot grow a backup forever.
export const MAX_STORED_EXERCISE_SETUPS = 32;
export const MAX_EXERCISE_SETUP_NAME = 32;
export const MIN_SETUP_INCREMENT_KG = 0.25;
export const MAX_SETUP_INCREMENT_KG = 20;

/**
 * Collision-resistant setup identity. Sequential ids (exs_1, exs_2, …) could
 * be reused after a definition was dropped or collide when merging backups from
 * two devices, which would attach old completed-set stamps to the wrong
 * equipment. The opaque suffix is bounded by setup-id's allowed characters.
 */
export function newExerciseSetupId() {
  return `exs_${Date.now().toString(36)}_${secureRandomSuffix(8)}`;
}

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

/** @param {unknown} value */
function cleanSetupName(value) {
  return String(value == null ? '' : value).trim().slice(0, MAX_EXERCISE_SETUP_NAME);
}

/** @param {unknown} value @returns {number|null} */
function cleanIncrementKg(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < MIN_SETUP_INCREMENT_KG || n > MAX_SETUP_INCREMENT_KG) return null;
  return Math.round(n * 100) / 100;
}

/** @param {unknown} raw */
function normalizeLadder(raw) {
  if (!isRecord(raw)) return { kg: [], lb: [] };
  return {
    kg: normalizeWeightList(/** @type {any} */ (raw).kg),
    lb: normalizeWeightList(/** @type {any} */ (raw).lb),
  };
}

/** @param {'kg'|'lb'|'lbs'|string} unit */
export function setupLadderUnitKey(unit) {
  return unit === 'lb' || unit === 'lbs' ? 'lb' : 'kg';
}

/**
 * Normalize one setup record for reads/mutations. Invalid ids/names return
 * null so a caller never adopts a nameless or malformed context.
 * @param {unknown} raw
 * @returns {{ id:string, name:string, incrementKg:number|null, ladder:{kg:number[],lb:number[]}, loadModel?:Record<string,any>, archived:boolean }|null}
 */
export function normalizeExerciseSetup(raw) {
  if (!isRecord(raw)) return null;
  const source = /** @type {any} */ (raw);
  const id = isSetupId(source.id) ? String(source.id).trim() : '';
  const name = cleanSetupName(source.name);
  if (!id || !name) return null;
  const ladder = normalizeLadder(source.ladder);
  const loadModel = normalizeSetupLoadModel(source.loadModel);
  return {
    id,
    name,
    incrementKg: cleanIncrementKg(source.incrementKg),
    ladder,
    ...(loadModel ? { loadModel } : {}),
    archived: source.archived === true,
  };
}

/** Keep only valid additive convention overrides for an equipment setup. */
export function normalizeSetupLoadModel(raw) {
  if (!isRecord(raw)) return undefined;
  const clean = validLoadModelFields(raw);
  // weightEntry/repEntry are accepted by validLoadModelFields and converted to
  // defaults by mergeLoadModel; keep them as explicit overrides.
  return Object.keys(clean).length ? clean : undefined;
}

/**
 * Read all stored setups (including archived) plus the resolved active setup.
 * Read-only: never mutates state.
 * @param {any} state
 * @param {string} name
 */
export function readExerciseSetupState(state, name) {
  const prefs = getExercisePrefs(state, name);
  const seen = new Set();
  /** @type {Array<{ id:string, name:string, incrementKg:number|null, ladder:{kg:number[],lb:number[]}, loadModel?:Record<string,any>, archived:boolean }>} */
  const setups = [];
  let activeCount = 0;
  for (const raw of Array.isArray(prefs.setups) ? prefs.setups : []) {
    const setup = normalizeExerciseSetup(raw);
    if (!setup || seen.has(setup.id) || setups.length >= MAX_STORED_EXERCISE_SETUPS) continue;
    if (!setup.archived && activeCount >= MAX_EXERCISE_SETUPS) continue;
    seen.add(setup.id);
    setups.push(setup);
    if (!setup.archived) activeCount += 1;
  }
  const activeCandidates = setups.filter((setup) => !setup.archived);
  const activeId = typeof prefs.activeSetupId === 'string' ? prefs.activeSetupId.trim() : '';
  const active = activeCandidates.find((setup) => setup.id === activeId) || null;
  return {
    setups,
    selectable: activeCandidates,
    active,
    activeId: active ? active.id : null,
  };
}

/** @param {any} state @param {string} name */
export function getActiveExerciseSetup(state, name) {
  return readExerciseSetupState(state, name).active;
}

/**
 * Resolve the setup context for a lookup.
 *   - `setupId === undefined`: the exercise's active setup (or legacy null)
 *   - `setupId === null`: explicitly the legacy/no-setup bucket
 *   - a string: that exact setup id (archived definitions still resolve);
 *     an unknown id stays isolated rather than falling back to the active setup.
 * The returned `id` is always the exact comparability bucket to use.
 * @param {any} state
 * @param {string} name
 * @param {string|null|undefined} setupId
 */
export function resolveExerciseSetupContext(state, name, setupId = undefined) {
  const read = readExerciseSetupState(state, name);
  if (setupId === undefined) {
    return { id: read.activeId, setup: read.active, known: !read.activeId || !!read.active, active: true };
  }
  if (setupId === null) {
    return { id: null, setup: null, known: true, active: false };
  }
  const normalized = readSetupId(setupId);
  if (!normalized.ok || !normalized.id) {
    return { id: null, setup: null, known: false, active: false, invalid: true };
  }
  const setup = read.setups.find((entry) => entry.id === normalized.id) || null;
  return { id: normalized.id, setup, known: !!setup, active: false };
}

/** @param {any} setup */
export function setupIncrementKg(setup) {
  return setup && Number.isFinite(Number(setup.incrementKg)) && Number(setup.incrementKg) > 0
    ? Number(setup.incrementKg) : null;
}

/**
 * The setup's ladder for the athlete's current display unit, or null when the
 * setup does not define one (callers then fall back to the equipment profile).
 * @param {any} setup
 * @param {'kg'|'lb'|'lbs'|string} [unit]
 * @returns {number[]|null}
 */
export function setupLadderForUnit(setup, unit = 'kg') {
  if (!setup || !isRecord(setup.ladder)) return null;
  const list = normalizeWeightList(setup.ladder[setupLadderUnitKey(unit)]);
  return list.length ? list : null;
}

/** @param {any[]} setups */
function nextSetupName(setups) {
  const names = new Set((Array.isArray(setups) ? setups : [])
    .filter((setup) => !setup?.archived)
    .map((setup) => String(setup?.name || '').trim().toLowerCase()));
  let n = (Array.isArray(setups) ? setups : []).filter((setup) => !setup?.archived).length + 1;
  while (names.has(`setup ${n}`.toLowerCase())) n += 1;
  return `Setup ${n}`;
}

/**
 * Replace the stored setup list and active selection atomically on the
 * preference owner. Archived entries supplied in `setups` are retained so
 * historical stamps keep resolving.
 * @param {any} state
 * @param {string} name
 * @param {unknown} setups
 * @param {string|null|undefined} activeSetupId
 * @returns {{ setups: any[], activeSetupId: string|null, droppedIds: string[] }}
 */
export function replaceExerciseSetups(state, name, setups, activeSetupId) {
  const seen = new Set();
  /** @type {any[]} */
  const clean = [];
  /** @type {string[]} */
  const droppedIds = [];
  let activeCount = 0;
  for (const raw of Array.isArray(setups) ? setups : []) {
    const setup = normalizeExerciseSetup(raw);
    const overActive = setup && !setup.archived && activeCount >= MAX_EXERCISE_SETUPS;
    if (!setup || seen.has(setup.id) || overActive || clean.length >= MAX_STORED_EXERCISE_SETUPS) {
      if (raw && typeof raw === 'object' && /** @type {any} */ (raw).id != null) {
        droppedIds.push(String(/** @type {any} */ (raw).id));
      }
      continue;
    }
    seen.add(setup.id);
    clean.push(setup);
    if (!setup.archived) activeCount += 1;
  }
  const active = clean.find((setup) => !setup.archived && setup.id === activeSetupId) || null;
  if (activeSetupId != null && activeSetupId !== '' && !active) {
    // The requested active setup was archived/removed or did not exist; keep
    // any other non-archived setup as the fallback rather than inventing one.
    const fallback = clean.find((setup) => !setup.archived) || null;
    setExercisePref(state, name, {
      setups: clean.length ? clean : null,
      activeSetupId: fallback ? fallback.id : null,
    });
    return { setups: clean, activeSetupId: fallback?.id || null, droppedIds };
  }
  setExercisePref(state, name, {
    setups: clean.length ? clean : null,
    activeSetupId: active ? active.id : null,
  });
  return { setups: clean, activeSetupId: active?.id || null, droppedIds };
}

/**
 * Add a setup and make it active. Seeds no hidden tuning; blank fields simply
 * inherit the app/equipment defaults.
 * @param {any} state
 * @param {string} name
 * @param {{ name?: string, incrementKg?: unknown, ladder?: unknown, loadModel?: unknown }} [patch]
 */
export function addExerciseSetup(state, name, patch = {}) {
  const current = readExerciseSetupState(state, name);
  const all = current.setups.map((setup) => JSON.parse(JSON.stringify(setup)));
  if (current.selectable.length >= MAX_EXERCISE_SETUPS || all.length >= MAX_STORED_EXERCISE_SETUPS) return null;
  const existingIds = new Set(all.map((setup) => setup.id));
  let id = newExerciseSetupId();
  while (existingIds.has(id)) id = newExerciseSetupId();
  const setup = normalizeExerciseSetup({
    id,
    name: cleanSetupName(patch.name) || nextSetupName(all),
    incrementKg: patch.incrementKg,
    ladder: patch.ladder,
    ...(patch.loadModel ? { loadModel: patch.loadModel } : {}),
    archived: false,
  });
  if (!setup) return null;
  all.push(setup);
  const saved = replaceExerciseSetups(state, name, all, setup.id);
  return saved.activeSetupId === setup.id ? setup : null;
}

/**
 * Rename/update one setup. Blank names are rejected; archived setups may still
 * be renamed so historical labels can be corrected.
 * @param {any} state
 * @param {string} name
 * @param {string} id
 * @param {{ name?: string, incrementKg?: unknown, ladder?: unknown, loadModel?: unknown }} [patch]
 */
export function updateExerciseSetup(state, name, id, patch = {}) {
  const current = readExerciseSetupState(state, name);
  const all = current.setups.map((setup) => JSON.parse(JSON.stringify(setup)));
  const index = all.findIndex((setup) => setup.id === id);
  if (index < 0) return null;
  const nextName = Object.prototype.hasOwnProperty.call(patch, 'name')
    ? cleanSetupName(patch.name)
    : all[index].name;
  if (!nextName) return null;
  const candidate = normalizeExerciseSetup({
    ...all[index],
    name: nextName,
    ...(Object.prototype.hasOwnProperty.call(patch, 'incrementKg') ? { incrementKg: patch.incrementKg } : {}),
    ...(Object.prototype.hasOwnProperty.call(patch, 'ladder') ? { ladder: patch.ladder } : {}),
    ...(Object.prototype.hasOwnProperty.call(patch, 'loadModel') ? { loadModel: patch.loadModel } : {}),
  });
  if (!candidate) return null;
  all[index] = candidate;
  replaceExerciseSetups(state, name, all, current.activeId);
  return candidate;
}

/**
 * Soft-remove a setup: kept as archived so completed history still resolves
 * its label, no longer offered for new sets. Becomes inactive if it was active.
 * @param {any} state
 * @param {string} name
 * @param {string} id
 */
export function removeExerciseSetup(state, name, id) {
  const current = readExerciseSetupState(state, name);
  const index = current.setups.findIndex((setup) => setup.id === id);
  if (index < 0) return false;
  const all = current.setups.map((setup) => JSON.parse(JSON.stringify(setup)));
  all[index].archived = true;
  const nextActive = current.activeId === id
    ? (all.find((setup) => !setup.archived)?.id || null)
    : current.activeId;
  replaceExerciseSetups(state, name, all, nextActive);
  return true;
}

/**
 * Restore a soft-removed setup and make it active again so its historical
 * context is immediately usable. Rejects an active-limit overflow.
 * @param {any} state @param {string} name @param {string} id
 */
export function restoreExerciseSetup(state, name, id) {
  const current = readExerciseSetupState(state, name);
  const index = current.setups.findIndex((setup) => setup.id === id);
  if (index < 0 || !current.setups[index].archived) return null;
  if (current.selectable.length >= MAX_EXERCISE_SETUPS) return null;
  const all = current.setups.map((setup) => JSON.parse(JSON.stringify(setup)));
  all[index].archived = false;
  const restored = normalizeExerciseSetup(all[index]);
  if (!restored) return null;
  all[index] = restored;
  replaceExerciseSetups(state, name, all, restored.id);
  return restored;
}

/**
 * Select an existing non-archived setup (or null for the legacy/no-setup
 * bucket). Rejects unknown/archived ids so a missing setup cannot masquerade as
 * active.
 * @param {any} state
 * @param {string} name
 * @param {string|null} id
 */
export function setActiveExerciseSetup(state, name, id) {
  const current = readExerciseSetupState(state, name);
  if (id == null || id === '') {
    setExercisePref(state, name, { activeSetupId: null });
    return true;
  }
  const normalized = readSetupId(id);
  if (!normalized.ok || !normalized.id) return false;
  const exists = current.setups.some((setup) => setup.id === normalized.id && !setup.archived);
  if (!exists) return false;
  setExercisePref(state, name, { activeSetupId: normalized.id });
  return true;
}

/**
 * Stamp a newly completed set with the exercise's active setup. Existing setup
 * stamps are never overwritten; no setup definitions means no stamp (legacy
 * compatible). Mutates only the passed row; returns it for convenience.
 * @param {any} set
 * @param {string} exerciseName
 * @param {any} state
 */
export function stampSetExerciseSetup(set, exerciseName, state) {
  if (!set || typeof set !== 'object' || set.c !== true) return set;
  const existing = readSetupId(set.setupId);
  if (!existing.ok) return set;
  if (existing.id) return set;
  const active = getActiveExerciseSetup(state, exerciseName);
  if (active) set.setupId = active.id;
  return set;
}

/**
 * Sanitize the additive preference fields inside one `settings.exercisePrefs`
 * entry for import/validation. Existing valid fields (note, link, mode, load
 * mode, basis, warmup, loadModel) are copied by the caller; this owns the new
 * progression/setup fields and reports repairs honestly.
 * @param {any} entry
 * @param {string} key
 * @param {Array<{kind:string,id:string,reason:string}>} dropped
 */
export function sanitizeExerciseProgressionPrefs(entry, key, dropped) {
  const source = isRecord(entry) ? { ...entry } : {};
  if (Object.prototype.hasOwnProperty.call(source, 'progressionStyle')) {
    if (!isProgressionStyle(source.progressionStyle)) {
      delete source.progressionStyle;
      dropped.push({ kind: 'preference', id: key, reason: 'invalid per-exercise progression style repaired' });
    }
  }
  const hasEffortKey = ['targetRirMin', 'targetRirMax', 'targetRpeMin', 'targetRpeMax']
    .some((field) => Object.prototype.hasOwnProperty.call(source, field));
  if (hasEffortKey) {
    const target = normalizeEffortTarget(source);
    for (const field of ['targetRirMin', 'targetRirMax', 'targetRpeMin', 'targetRpeMax']) delete source[field];
    if (target) {
      source.targetRirMin = target.rirMin;
      source.targetRirMax = target.rirMax;
    } else {
      dropped.push({ kind: 'preference', id: key, reason: 'invalid per-exercise effort range repaired' });
    }
  }
  if (Object.prototype.hasOwnProperty.call(source, 'setups') || Object.prototype.hasOwnProperty.call(source, 'activeSetupId')) {
    const seen = new Set();
    const setups = [];
    let activeCount = 0;
    for (const raw of Array.isArray(source.setups) ? source.setups : []) {
      const setup = normalizeExerciseSetup(raw);
      const overActive = setup && !setup.archived && activeCount >= MAX_EXERCISE_SETUPS;
      if (!setup || seen.has(setup.id) || overActive || setups.length >= MAX_STORED_EXERCISE_SETUPS) {
        dropped.push({ kind: 'preference', id: key, reason: 'invalid, duplicate or over-limit exercise setup repaired' });
        continue;
      }
      seen.add(setup.id);
      setups.push(setup);
      if (!setup.archived) activeCount += 1;
    }
    const activeRaw = source.activeSetupId;
    delete source.setups;
    delete source.activeSetupId;
    if (setups.length) source.setups = setups;
    if (activeRaw != null && activeRaw !== '') {
      const active = typeof activeRaw === 'string'
        ? setups.find((setup) => !setup.archived && setup.id === activeRaw.trim())
        : null;
      if (active) source.activeSetupId = active.id;
      else dropped.push({ kind: 'preference', id: key, reason: 'active exercise setup did not resolve' });
    }
  }
  return source;
}
