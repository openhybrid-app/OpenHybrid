// @ts-check
// =============================================================================
// SETTINGS SEARCH (js/settings/search.js)
//
// One local search over the Settings 3.0 directory: leaves (Profile included)
// and registered setting keys. Pure and testable; state only gates
// module-hidden entries through the same visibility rules the leaves use.
// Synonyms map ordinary language to the stored labels, category labels are
// searchable, and every result carries a truthful live value preview.
// =============================================================================
import { moduleEnabled } from '../modules.js';
import { settingSummary, settingVisible, settingsEntry, settingsPageById, settingsRegistryKeys } from './registry.js';
import {
  SETTINGS_CATEGORIES, SETTINGS_CATEGORY_BY_PAGE, SETTINGS_CONTROL_ICONS,
  SETTINGS_CONTROL_TONES, SETTINGS_PAGE_META, settingsCategoryById,
} from './categories.js';
import { pageSearchPreview } from './summaries.js';

function normalize(value) {
  return String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Everyday synonyms for Settings vocabulary. Each entry is the normalized
 * query phrase → extra terms searched in addition to the literal query.
 * Exact literal matches always rank above synonym-only matches.
 * @type {Readonly<Record<string, ReadonlyArray<string>>>}
 */
export const SETTINGS_SEARCH_SYNONYMS = Object.freeze({
  night: ['dark', 'studio', 'theme'],
  'night mode': ['dark', 'theme', 'appearance'],
  'dark mode': ['dark', 'theme'],
  'light mode': ['light', 'theme'],
  'font size': ['text size', 'text size', 'accessibility'],
  'text size': ['font size', 'accessibility'],
  imperial: ['lbs', 'miles', 'inches', 'pounds', 'weight unit', 'distance unit'],
  metric: ['kg', 'km', 'cm', 'weight unit', 'distance unit'],
  lbs: ['pounds', 'weight unit'],
  pounds: ['lbs', 'weight unit'],
  kg: ['kilograms', 'weight unit'],
  kilograms: ['kg', 'weight unit'],
  vibration: ['haptics', 'sound', 'vibration'],
  haptic: ['vibration', 'haptics'],
  haptics: ['vibration', 'feedback'],
  ongoing: ['active workout notification', 'live update', 'lock screen'],
  'live update': ['active workout notification', 'ongoing', 'lock screen'],
  'lock screen': ['lock-screen detail', 'active workout notification', 'privacy'],
  lockscreen: ['lock screen', 'lock-screen detail'],
  rest: ['rest timer', 'rest tiers', 'rest periods', 'rest alert'],
  backup: ['backup', 'restore', 'export'],
  restore: ['restore', 'backup', 'import'],
  export: ['export', 'backup'],
  delete: ['reset', 'delete', 'privacy'],
  privacy: ['privacy', 'data & privacy'],
  garmin: ['garmin connect', 'connected apps'],
  watch: ['watches', 'garmin', 'fit', 'connected apps'],
  watches: ['watch', 'garmin', 'fit'],
  'health connect': ['connected apps', 'health'],
  notifications: ['notifications', 'reminders', 'alerts'],
  notification: ['reminders', 'alerts'],
  alerts: ['alerts', 'reminders', 'notifications'],
  sound: ['sound', 'volume', 'vibration'],
  units: ['units', 'weight unit', 'distance unit'],
  appearance: ['appearance', 'theme', 'look'],
  accessibility: ['text size', 'reduced motion', 'haptics'],
  'weekly frequency': ['training days per week', 'frequency'],
  profile: ['profile', 'athlete'],
});

/** In-order character subsequence, e.g. `thm` → `theme`. */
export function isSubsequence(needle, haystack) {
  let index = 0;
  for (const char of haystack) {
    if (char === needle[index]) index += 1;
    if (index === needle.length) return true;
  }
  return needle.length === 0;
}

/**
 * Score one field against the query. Lower is better; null means no match.
 * Subsequence matching is scoped to one word/field so unrelated keywords
 * cannot combine into a spurious match (the old "backup" → Equipment hit).
 * @param {string} field
 * @param {string} needle
 */
export function fieldMatchScore(field, needle) {
  const hay = normalize(field);
  if (!hay || !needle) return null;
  if (hay === needle) return 0;
  if (hay.startsWith(needle)) return 1;
  const words = hay.split(/[^a-z0-9]+/).filter(Boolean);
  if (words.includes(needle)) return 2;
  if (hay.includes(needle)) {
    if (needle.length <= 2 && !words.some((word) => word.startsWith(needle))) return null;
    return 3;
  }
  if (!needle.includes(' ') && needle.length >= 3 && words.some((word) =>
    word.length >= needle.length && isSubsequence(needle, word))) return 7;
  return null;
}

/**
 * Literal query plus synonym terms, with a small rank penalty for
 * synonym-only matches so an exact label always wins.
 * @param {string} needle
 * @returns {Array<{ term: string, penalty: number }>}
 */
export function searchTerms(needle) {
  const base = normalize(needle);
  if (!base) return [];
  const terms = [{ term: base, penalty: 0 }];
  const seen = new Set([base]);
  const add = (term, penalty) => {
    const value = normalize(term);
    if (!value || seen.has(value)) return;
    seen.add(value);
    terms.push({ term: value, penalty });
  };
  for (const synonym of SETTINGS_SEARCH_SYNONYMS[base] || []) add(synonym, 1);
  // Word-level defaults for multi-word queries: "dark theme" also searches
  // "dark" and "theme" individually.
  if (base.includes(' ')) {
    for (const word of base.split(' ')) {
      if (word.length < 3) continue;
      add(word, 2);
      for (const synonym of SETTINGS_SEARCH_SYNONYMS[word] || []) add(synonym, 2);
    }
  }
  return terms;
}

/** @param {ReadonlyArray<string>} fields @param {string} categoryLabel @param {ReturnType<typeof searchTerms>} terms */
function bestFieldScore(fields, categoryLabel, terms) {
  let best = null;
  for (const field of fields) {
    for (const { term, penalty } of terms) {
      const score = fieldMatchScore(field, term);
      if (score == null) continue;
      const ranked = score + penalty;
      if (best == null || ranked < best) best = ranked;
    }
  }
  const base = terms[0];
  if (base && categoryLabel) {
    const categoryScore = fieldMatchScore(categoryLabel, base.term);
    if (categoryScore != null) {
      const ranked = categoryScore + 2;
      if (best == null || ranked < best) best = ranked;
    }
  }
  return best;
}

/** @param {any} entry */
function entryLeafPage(entry) {
  const page = String(entry?.page || '');
  if (page === 'profile' || page.startsWith('profile.')) return 'profile';
  return settingsPageById(page) ? page : '';
}

/** @param {string} pageId */
function pageModule(pageId) {
  const meta = SETTINGS_PAGE_META[pageId];
  if (meta?.module) return meta.module;
  if (String(pageId).startsWith('connections.')) return 'health';
  return '';
}

/** @param {string} leafId */
function categoryForLeaf(leafId) {
  const categoryId = SETTINGS_CATEGORY_BY_PAGE[leafId]
    || (String(leafId).startsWith('connections.') ? 'connected-apps' : '');
  return categoryId ? settingsCategoryById(categoryId) : null;
}

/**
 * @typedef {{
 *   kind: 'page'|'setting',
 *   context: string,
 *   label: string,
 *   icon: string,
 *   tone: string,
 *   summary: string,
 *   value: string,
 *   ariaLabel: string,
 * }} SettingsSearchResult
 */

/**
 * Search leaves and registered visible settings.
 * @param {any} state
 * @param {string} query
 * @param {{ limit?: number }} [options]
 * @returns {SettingsSearchResult[]}
 */
export function searchSettings(state, query, { limit = 16 } = {}) {
  const needle = normalize(query);
  if (!needle) return [];
  const terms = searchTerms(needle);
  /** @type {Array<SettingsSearchResult & { _score: number, _order: number }>} */
  const ranked = [];
  let order = 0;

  for (const category of SETTINGS_CATEGORIES) {
    for (const leafId of category.leaves) {
      const meta = SETTINGS_PAGE_META[leafId];
      if (!meta) continue;
      if (meta.module && !moduleEnabled(state, meta.module)) continue;
      const label = leafId === 'profile' ? 'Profile' : (settingsPageById(leafId)?.label || leafId);
      const score = bestFieldScore([label, ...meta.keywords], category.label, terms);
      if (score == null) continue;
      const value = pageSearchPreview(leafId, state);
      ranked.push({
        kind: 'page',
        context: leafId,
        label,
        icon: meta.icon,
        tone: meta.tone,
        summary: category.label,
        value,
        ariaLabel: value ? `${label}. ${category.label} · ${value}` : `${label}. ${category.label}`,
        _score: score,
        _order: order++,
      });
    }
  }

  for (const key of settingsRegistryKeys()) {
    const entry = settingsEntry(key);
    if (!entry || entry.deprecated || entry.type === 'system') continue;
    if (!settingVisible(state, entry)) continue;
    const leafId = entryLeafPage(entry);
    if (!leafId) continue;
    const gate = pageModule(leafId);
    if (gate && !moduleEnabled(state, gate)) continue;
    const category = categoryForLeaf(leafId);
    const leafMeta = SETTINGS_PAGE_META[leafId];
    const pageLabel = leafId === 'profile' ? 'Profile' : (settingsPageById(leafId)?.label || '');
    const score = bestFieldScore([entry.label, ...(entry.keywords || [])], category?.label || '', terms);
    if (score == null) continue;
    const value = settingSummary(entry, state);
    ranked.push({
      kind: 'setting',
      context: entry.key,
      label: entry.label,
      icon: SETTINGS_CONTROL_ICONS[entry.key] || leafMeta?.icon || 'sliders',
      tone: SETTINGS_CONTROL_TONES[entry.key] || leafMeta?.tone || 'slate',
      summary: category ? `${category.label} · ${pageLabel}` : pageLabel,
      value,
      ariaLabel: value
        ? `${entry.label}. ${category ? `${category.label} · ` : ''}${pageLabel} · ${value}`
        : `${entry.label}. ${category ? `${category.label} · ` : ''}${pageLabel}`,
      _score: score,
      _order: order++,
    });
  }

  ranked.sort((a, b) => a._score - b._score || a._order - b._order);
  return ranked.slice(0, limit).map(({ _score, _order, ...result }) => result);
}
