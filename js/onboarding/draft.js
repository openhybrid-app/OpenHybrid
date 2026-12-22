// @ts-check
// =============================================================================
// ONBOARDING DRAFT (js/onboarding/draft.js)
//
// An interrupted first-run setup must not lose the answers already given, but a
// draft is not training data: it lives under its own bounded local key, never
// enters appState, exports, backups or the Android private mirror, and is
// cleared on finish, restore or full data reset. Pure sanitizer + tiny storage
// wrapper so every field can be tested without a DOM.
// =============================================================================
import { isCanonicalSex, normalizeSex } from '../profile/sex.js';

export const ONBOARDING_DRAFT_KEY = 'openhybrid_onboarding_draft_v1';
export const ONBOARDING_DRAFT_VERSION = 1;

const INTERESTS = new Set(['strength', 'running']);
const LEVELS = new Set(['beginner', 'intermediate', 'advanced']);
const FREQUENCIES = new Set(['low', 'some', 'high', 'daily']);
const SESSIONS = new Set([30, 45, 60, 90]);
const RECOVERY = new Set(['low', 'ok', 'fresh']);
const EQUIPMENT = new Set(['home', 'gym']);
const BODY_GOALS = new Set(['cut', 'maintain', 'bulk']);
const WEIGHT_UNITS = new Set(['kg', 'lb']);
const DISTANCE_UNITS = new Set(['km', 'mi']);

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const boundedText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/**
 * Coerce untrusted/old draft data to the bounded shape the UI can apply.
 * Returns null when there is no usable draft.
 * @param {unknown} raw
 */
export function sanitizeOnboardingDraft(raw) {
  if (!isRecord(raw)) return null;
  const source = /** @type {Record<string, any>} */ (raw);
  if (source.v !== ONBOARDING_DRAFT_VERSION) return null;
  const stepRaw = Number(source.step);
  const step = Number.isInteger(stepRaw) ? Math.max(1, Math.min(5, stepRaw)) : 1;
  const interests = Array.isArray(source.interests)
    ? [...new Set(source.interests.filter((item) => typeof item === 'string' && INTERESTS.has(item)))]
    : [];
  const level = typeof source.level === 'string' && LEVELS.has(source.level) ? source.level : 'intermediate';
  const frequency = typeof source.frequency === 'string' && FREQUENCIES.has(source.frequency) ? source.frequency : 'some';
  const session = Number(source.sessionMinutes);
  const sessionMinutes = SESSIONS.has(session) ? session : 45;
  const recovery = typeof source.recovery === 'string' && RECOVERY.has(source.recovery) ? source.recovery : 'ok';
  const equipmentTier = source.equipmentTier === 'home' ? 'home' : 'gym';
  const weightGoal = typeof source.weightGoal === 'string' && BODY_GOALS.has(source.weightGoal) ? source.weightGoal : 'maintain';
  const weightUnit = source.weightUnit === 'lb' ? 'lb' : 'kg';
  const distanceUnit = source.distanceUnit === 'mi' ? 'mi' : 'km';
  const sex = isCanonicalSex(source.sex) ? normalizeSex(source.sex) : null;
  const profileOpen = source.profileOpen === true || step > 1;
  // A profile is required before later steps can be resumed. Without a name or
  // an explicit Sex choice the draft stays on the profile panel so the mandatory
  // gate is never skipped.
  const name = boundedText(source.name, 60);
  const resumableStep = step > 1 && name && sex ? step : 1;
  return {
    v: ONBOARDING_DRAFT_VERSION,
    step: resumableStep,
    profileOpen: resumableStep > 1 ? true : profileOpen,
    name,
    sex,
    interests,
    level,
    frequency,
    sessionMinutes,
    recovery,
    equipmentTier,
    weightGoal,
    weightUnit,
    distanceUnit,
    bodyWeight: boundedText(source.bodyWeight, 16),
    program: boundedText(source.program, 96),
  };
}

/** @param {Storage|undefined|null} [storage] */
function defaultStorage(storage) {
  if (storage !== undefined) return storage;
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

/** @param {Storage|undefined|null} [storage] */
export function readOnboardingDraft(storage) {
  const store = defaultStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(ONBOARDING_DRAFT_KEY);
    if (!raw) return null;
    return sanitizeOnboardingDraft(JSON.parse(raw));
  } catch {
    return null;
  }
}

/**
 * @param {any} draft
 * @param {Storage|undefined|null} [storage]
 */
export function writeOnboardingDraft(draft, storage) {
  const clean = sanitizeOnboardingDraft(draft);
  if (!clean) return false;
  const store = defaultStorage(storage);
  if (!store) return false;
  try {
    store.setItem(ONBOARDING_DRAFT_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

/** @param {Storage|undefined|null} [storage] */
export function clearOnboardingDraft(storage) {
  const store = defaultStorage(storage);
  if (!store) return false;
  try {
    store.removeItem(ONBOARDING_DRAFT_KEY);
    return true;
  } catch {
    return false;
  }
}
