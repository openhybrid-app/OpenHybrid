// @ts-check
// =============================================================================
// SHARE STUDIO PREFERENCES (js/share/studio-prefs.js)
//
// Pure storage contract for the Share Studio. Preferences live in ONE object
// setting (`state.settings.shareStudio`) so they follow the same backup,
// import, reset and migration rules as every other setting. Saved presets are
// snapshots of those preferences, never a second design store.
// =============================================================================
import { SHARE_THEME_PRESETS } from '../theme/tokens.js';

export const SHARE_TEMPLATES = Object.freeze([
  'summary', 'photo', 'strength', 'minimal', 'sticker', 'detailed',
]);

export const SHARE_TEMPLATE_LABELS = Object.freeze({
  summary: 'Summary',
  photo: 'Photo',
  strength: 'Strength',
  minimal: 'Minimal',
  sticker: 'Sticker',
  detailed: 'Detailed',
});

export const SHARE_ASPECTS = Object.freeze(['story', 'portrait', 'square']);

export const SHARE_ASPECT_LABELS = Object.freeze({
  story: 'Story',
  portrait: 'Portrait',
  square: 'Square',
});

export const SHARE_ASPECT_RATIOS = Object.freeze({
  story: '9:16',
  portrait: '4:5',
  square: '1:1',
});

export const SHARE_THEME_IDS = Object.freeze(['dark', 'light', 'accent', 'custom']);

export const SHARE_EXERCISE_MODES = Object.freeze(['top', 'all', 'sets']);

export const SHARE_EXERCISE_MODE_LABELS = Object.freeze({
  top: 'Top lifts',
  all: 'All exercises',
  sets: 'Full sets',
});

export const SHARE_EXERCISE_LIMITS = Object.freeze([3, 5, 8, 12]);

export const SHARE_CONTENT_KEYS = Object.freeze([
  'title', 'date', 'duration', 'volume', 'sets', 'prs', 'exercises',
  'muscleMap', 'streak', 'heartRate', 'logo',
]);

export const SHARE_CONTENT_LABELS = Object.freeze({
  title: 'Title',
  date: 'Date',
  duration: 'Duration',
  volume: 'Volume',
  sets: 'Sets',
  prs: 'PRs',
  exercises: 'Exercises',
  muscleMap: 'Muscle map',
  streak: 'Streak',
  heartRate: 'Heart rate',
  logo: 'Logo',
});

export const MAX_SHARE_PRESETS = 12;
export const MAX_SHARE_PRESET_NAME = 40;

const TEMPLATE_SET = new Set(SHARE_TEMPLATES);
const ASPECT_SET = new Set(SHARE_ASPECTS);
const THEME_SET = new Set(SHARE_THEME_IDS);
const MODE_SET = new Set(SHARE_EXERCISE_MODES);
const LIMIT_SET = new Set(SHARE_EXERCISE_LIMITS);
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const PRESET_ID = /^[A-Za-z0-9_-]{1,64}$/;

const DEFAULT_CONTENT = Object.freeze({
  title: true,
  date: true,
  duration: true,
  volume: true,
  sets: true,
  prs: true,
  exercises: true,
  muscleMap: true,
  streak: true,
  heartRate: true,
  logo: true,
});

const DEFAULT_PHOTO = Object.freeze({
  zoom: 1,
  x: 0,
  y: 0,
  dim: 35,
  blur: 0,
});

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const clamp = (value, min, max, fallback) => {
  const number = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};

/** @param {unknown} value */
export function validShareColor(value) {
  return typeof value === 'string' && HEX_COLOR.test(value.trim());
}

/** Expand three-digit hex notation to six digits; reject other formats. */
export function normalizeShareColor(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const text = value.trim();
  if (/^#[0-9a-f]{3}$/i.test(text)) {
    return `#${text[1]}${text[1]}${text[2]}${text[2]}${text[3]}${text[3]}`.toLowerCase();
  }
  return /^#[0-9a-f]{6}$/i.test(text) ? text.toLowerCase() : fallback;
}

/** Fresh defaults, never a shared mutable object. */
export function defaultShareStudioPrefs() {
  return {
    template: 'summary',
    aspect: 'portrait',
    theme: 'dark',
    colors: {
      bg: SHARE_THEME_PRESETS.dark.bg.toLowerCase(),
      text: SHARE_THEME_PRESETS.dark.text.toLowerCase(),
      accent: SHARE_THEME_PRESETS.dark.accent.toLowerCase(),
    },
    content: { ...DEFAULT_CONTENT },
    exerciseMode: 'all',
    exerciseLimit: 5,
    photo: { ...DEFAULT_PHOTO },
    presets: [],
  };
}

/** @param {unknown} raw */
function normalizeContent(raw) {
  const source = isRecord(raw) ? raw : {};
  const out = {};
  for (const key of SHARE_CONTENT_KEYS) out[key] = source[key] !== false;
  return out;
}

/** @param {unknown} raw */
function normalizeColors(raw) {
  const source = isRecord(raw) ? raw : {};
  const fallback = SHARE_THEME_PRESETS.custom;
  return {
    bg: normalizeShareColor(source.bg, fallback.bg.toLowerCase()),
    text: normalizeShareColor(source.text, fallback.text.toLowerCase()),
    accent: normalizeShareColor(source.accent, fallback.accent.toLowerCase()),
  };
}

/** @param {unknown} raw */
function normalizePhoto(raw) {
  const source = isRecord(raw) ? raw : {};
  return {
    zoom: clamp(source.zoom, 1, 3, DEFAULT_PHOTO.zoom),
    x: clamp(source.x, -100, 100, DEFAULT_PHOTO.x),
    y: clamp(source.y, -100, 100, DEFAULT_PHOTO.y),
    dim: clamp(source.dim, 0, 80, DEFAULT_PHOTO.dim),
    blur: clamp(source.blur, 0, 12, DEFAULT_PHOTO.blur),
  };
}

/** @param {unknown} raw @param {Set<string>} usedIds */
function normalizePreset(raw, usedIds) {
  if (!isRecord(raw)) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, MAX_SHARE_PRESET_NAME) : '';
  if (!name) return null;
  let id = typeof raw.id === 'string' && PRESET_ID.test(raw.id) ? raw.id : '';
  if (!id || usedIds.has(id)) {
    let index = 1;
    while (usedIds.has(`preset-${index}`)) index += 1;
    id = `preset-${index}`;
  }
  usedIds.add(id);
  return {
    id,
    name,
    prefs: snapshotPrefs(normalizeShareStudioPrefs({ ...(isRecord(raw.prefs) ? raw.prefs : {}), presets: [] })),
  };
}

/** @param {ReturnType<typeof defaultShareStudioPrefs>} prefs */
function snapshotPrefs(prefs) {
  return {
    template: prefs.template,
    aspect: prefs.aspect,
    theme: prefs.theme,
    colors: { ...prefs.colors },
    content: { ...prefs.content },
    exerciseMode: prefs.exerciseMode,
    exerciseLimit: prefs.exerciseLimit,
    photo: { ...prefs.photo },
  };
}

/**
 * Accept any stored/imported object and return a complete, bounded preference
 * object. Unknown keys are dropped; invalid colours and numbers fall back.
 * @param {unknown} raw
 */
export function normalizeShareStudioPrefs(raw) {
  const source = isRecord(raw) ? raw : {};
  const defaults = defaultShareStudioPrefs();
  const presets = [];
  const usedIds = new Set();
  for (const entry of Array.isArray(source.presets) ? source.presets : []) {
    if (presets.length >= MAX_SHARE_PRESETS) break;
    const preset = normalizePreset(entry, usedIds);
    if (preset) presets.push(preset);
  }
  return {
    template: typeof source.template === 'string' && TEMPLATE_SET.has(source.template) ? source.template : defaults.template,
    aspect: typeof source.aspect === 'string' && ASPECT_SET.has(source.aspect) ? source.aspect : defaults.aspect,
    theme: typeof source.theme === 'string' && THEME_SET.has(source.theme) ? source.theme : defaults.theme,
    colors: normalizeColors(source.colors),
    content: normalizeContent(source.content),
    exerciseMode: typeof source.exerciseMode === 'string' && MODE_SET.has(source.exerciseMode) ? source.exerciseMode : defaults.exerciseMode,
    exerciseLimit: typeof source.exerciseLimit === 'number' && LIMIT_SET.has(source.exerciseLimit)
      ? source.exerciseLimit : defaults.exerciseLimit,
    photo: normalizePhoto(source.photo),
    presets,
  };
}

/** Compare the canonical JSON-shaped preference value without depending on key order.
 * @param {unknown} actual @param {unknown} expected
 */
function samePreferenceValue(actual, expected) {
  if (actual === expected) return true;
  if (Array.isArray(actual) && Array.isArray(expected)) {
    return actual.length === expected.length && actual.every((value, i) => samePreferenceValue(value, expected[i]));
  }
  if (!isRecord(actual) || !isRecord(expected)) return false;
  const keys = Object.keys(expected);
  return Object.keys(actual).length === keys.length && keys.every((key) => Object.hasOwn(actual, key) && samePreferenceValue(actual[key], expected[key]));
}

/** @param {unknown} raw */
export function isCanonicalShareStudioPrefs(raw) {
  return samePreferenceValue(raw, normalizeShareStudioPrefs(raw));
}

/** @param {unknown} prefs */
export function isDefaultShareStudioPrefs(prefs) {
  return JSON.stringify(normalizeShareStudioPrefs(prefs)) === JSON.stringify(defaultShareStudioPrefs());
}

/** @param {unknown} prefs */
function nextPresetId(prefs) {
  const used = new Set((isRecord(prefs) && Array.isArray(prefs.presets) ? prefs.presets : [])
    .map((preset) => preset?.id).filter(Boolean));
  let index = 1;
  while (used.has(`preset-${index}`)) index += 1;
  return `preset-${index}`;
}

/**
 * Save the current design as a preset.
 * @param {unknown} prefs
 * @param {unknown} name
 * @param {string} [id]
 * @returns {{ prefs: ReturnType<typeof defaultShareStudioPrefs>, added: boolean, reason?: string, preset?: any }}
 */
export function withSharePreset(prefs, name, id) {
  const normalized = normalizeShareStudioPrefs(prefs);
  const label = typeof name === 'string' ? name.trim().slice(0, MAX_SHARE_PRESET_NAME) : '';
  if (!label) return { prefs: normalized, added: false, reason: 'Give the preset a name.' };
  if (normalized.presets.length >= MAX_SHARE_PRESETS) {
    return { prefs: normalized, added: false, reason: `You can keep ${MAX_SHARE_PRESETS} presets.` };
  }
  const preset = {
    id: typeof id === 'string' && PRESET_ID.test(id) && !normalized.presets.some((entry) => entry.id === id) ? id : nextPresetId(normalized),
    name: label,
    prefs: snapshotPrefs(normalized),
  };
  return {
    prefs: { ...normalized, presets: [...normalized.presets, preset] },
    added: true,
    preset,
  };
}

/** @param {unknown} prefs @param {unknown} id */
export function removeSharePreset(prefs, id) {
  const normalized = normalizeShareStudioPrefs(prefs);
  return {
    ...normalized,
    presets: normalized.presets.filter((preset) => preset.id !== id),
  };
}

/**
 * Apply a saved preset's design. Presets themselves stay untouched.
 * @param {unknown} prefs @param {unknown} id
 */
export function applySharePreset(prefs, id) {
  const normalized = normalizeShareStudioPrefs(prefs);
  const preset = normalized.presets.find((entry) => entry.id === id);
  if (!preset) return null;
  return normalizeShareStudioPrefs({ ...preset.prefs, presets: normalized.presets });
}

/**
 * Merge two devices' preferences without losing either side's presets. The
 * current design wins unless it is still the untouched default; presets union
 * by design and name; colliding device-local IDs are reassigned.
 * @param {unknown} current
 * @param {unknown} imported
 */
export function mergeShareStudioPrefs(current, imported, omitted = /** @type {string[]} */ ([])) {
  const local = normalizeShareStudioPrefs(current);
  const file = normalizeShareStudioPrefs(imported);
  const base = isDefaultShareStudioPrefs(local) ? file : local;
  const presets = [...base.presets];
  const ids = new Set(presets.map((preset) => preset.id));
  const signature = (preset) => JSON.stringify([preset.name, preset.prefs]);
  const signatures = new Set(presets.map(signature));
  for (const preset of file.presets) {
    if (signatures.has(signature(preset))) continue;
    if (presets.length >= MAX_SHARE_PRESETS) { omitted.push(preset.id); continue; }
    const id = ids.has(preset.id) ? nextPresetId({ presets }) : preset.id;
    presets.push({ ...preset, id });
    ids.add(id);
    signatures.add(signature(preset));
  }
  return normalizeShareStudioPrefs({ ...base, presets });
}
