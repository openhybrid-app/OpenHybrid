// @ts-check
// =============================================================================
// ANATOMY — restored licensed Body Muscles geometry (Apache-2.0)
//
// The owner rejected the replacement artwork introduced in v0.20.0 and asked
// for the original vendored anatomical artwork to be restored exactly. The
// static SVG path geometry lives in `js/home/body-paths.js` (Body Muscles by
// Ivan Vulović, Apache-2.0 — see NOTICE.md and LICENSES/Apache-2.0.txt).
//
// This module adapts that restored geometry to the interactive v0.20.0
// Training map without changing the artwork: original front/back view boxes,
// original path order, original muscles and original heat classes (`bm-*`).
// New interactivity (selection, direct/assisting controls, accessible native
// selector) wraps the original paths rather than drawing replacement figures.
// =============================================================================
import { BODY_FRONT_PATHS, BODY_BACK_PATHS } from '../home/body-paths.js';
import { MUSCLE_REGIONS } from '../home/session-muscles.js';
import { esc } from './views/screen-kit.js';

export const ANATOMY_FRONT_PATHS = BODY_FRONT_PATHS;
export const ANATOMY_BACK_PATHS = BODY_BACK_PATHS;

/** Canonical muscle keys, in the established interactive-map order. */
export const ANATOMY_MUSCLE_KEYS = Object.freeze([
  'side_delts', 'front_delts', 'upper_chest', 'chest', 'lats', 'forearms',
  'brachialis', 'biceps', 'core', 'adductors', 'quads', 'calves',
  'rear_delts', 'triceps', 'upper_back', 'traps', 'erectors', 'glutes', 'hamstrings',
]);

/**
 * Primary owner for each original region, preserving every original path in
 * its original paint order while giving each of the 19 selectable muscles a
 * stable addressable group. Shared regions still highlight for every muscle
 * that maps to them (`MUSCLE_REGIONS`) and keep their combined region heat.
 */
export const REGION_PRIMARY_MUSCLE = Object.freeze({
  chest: ['chest-lower-left', 'chest-lower-right'],
  upper_chest: ['chest-upper-left', 'chest-upper-right'],
  lats: [
    'lats-upper-left', 'lats-mid-left', 'lats-lower-left',
    'lats-upper-right', 'lats-mid-right', 'lats-lower-right',
  ],
  upper_back: ['traps-upper-left', 'traps-upper-right'],
  traps: [
    'traps-mid-left', 'traps-lower-left', 'traps-mid-right', 'traps-lower-right',
  ],
  erectors: [
    'lower-back-erectors-left', 'lower-back-erectors-right',
    'lower-back-ql-left', 'lower-back-ql-right', 'spine',
  ],
  quads: ['quads-left', 'quads-right'],
  hamstrings: [
    'hamstrings-medial-left', 'hamstrings-lateral-left',
    'hamstrings-medial-right', 'hamstrings-lateral-right',
  ],
  glutes: [
    'gluteus-maximus-left', 'gluteus-medius-left',
    'gluteus-maximus-right', 'gluteus-medius-right',
  ],
  adductors: ['adductors-left', 'adductors-right'],
  calves: [
    'calves-gastroc-medial-left', 'calves-gastroc-lateral-left', 'calves-soleus-left',
    'calves-gastroc-medial-right', 'calves-gastroc-lateral-right', 'calves-soleus-right',
  ],
  front_delts: ['shoulder-front-left', 'shoulder-front-right'],
  side_delts: ['shoulder-side-left', 'shoulder-side-right'],
  rear_delts: ['deltoid-rear-left', 'deltoid-rear-right'],
  biceps: ['biceps-left', 'biceps-right'],
  triceps: [
    'triceps-long-left', 'triceps-lateral-left',
    'triceps-long-right', 'triceps-lateral-right',
  ],
  forearms: [
    'forearm-left', 'forearm-right',
    'forearm-flexors-left', 'forearm-extensors-left',
    'forearm-flexors-right', 'forearm-extensors-right',
  ],
  core: [
    'abs-upper-left', 'abs-upper-right', 'abs-lower-left', 'abs-lower-right',
    'obliques-left', 'obliques-right',
    'serratus-anterior-left', 'serratus-anterior-right',
  ],
});

/** reverse map: original region id -> primary canonical muscle */
const PRIMARY_BY_REGION = Object.freeze(
  Object.fromEntries(Object.entries(REGION_PRIMARY_MUSCLE)
    .flatMap(([muscle, regions]) => regions.map((region) => [region, muscle]))),
);

const HEAT_BUCKETS = Object.freeze([
  { min: 0.82, className: 'bm-h4', level: 4 },
  { min: 0.58, className: 'bm-h3', level: 3 },
  { min: 0.34, className: 'bm-h2', level: 2 },
  { min: 0.01, className: 'bm-h1', level: 1 },
]);

/** @param {number} intensity 0..1 */
export function anatomyHeatClass(intensity) {
  const value = Number(intensity) || 0;
  for (const bucket of HEAT_BUCKETS) {
    if (value >= bucket.min) return bucket.className;
  }
  return 'bm-base';
}

/** @param {number} intensity 0..1 */
export function anatomyHeatLevel(intensity) {
  const value = Number(intensity) || 0;
  for (const bucket of HEAT_BUCKETS) {
    if (value >= bucket.min) return bucket.level;
  }
  return 0;
}

/** Both original views, exported with their exact source coordinate boxes. */
export const BODY_MAP_VIEWS = Object.freeze({
  front: { viewBox: '0 0 34 95', paths: BODY_FRONT_PATHS },
  back: { viewBox: '35 0 34 95', paths: BODY_BACK_PATHS },
});

/** Keep the existing test/debug helper contract (used by legacy callers). */
export function mirrorPathData(d) {
  const tokens = String(d || '').match(/[A-Za-z]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || [];
  const out = [];
  let index = 0;
  const number = () => Number(tokens[index++]);
  while (index < tokens.length) {
    const command = tokens[index++];
    if (!/^[A-Z]$/.test(command)) break;
    if (command === 'Z') { out.push('Z'); continue; }
    out.push(command);
    const arity = { M: 2, L: 2, C: 6, Q: 4, S: 4, T: 2 }[command] || 0;
    if (!arity) break;
    for (let i = 0; i < arity; i += 2) {
      const x = number();
      const y = number();
      out.push(String(Math.round((200 - x) * 1000) / 1000), String(Math.round(y * 1000) / 1000));
    }
  }
  return out.join(' ');
}

function musclesForRegion(regionId) {
  return Object.entries(MUSCLE_REGIONS)
    .filter(([, regions]) => regions.includes(regionId))
    .map(([muscle]) => muscle);
}

function regionIntensity(regionId, intensities) {
  let max = 0;
  for (const muscle of musclesForRegion(regionId)) {
    const value = Number(intensities[muscle]) || 0;
    if (value > max) max = value;
  }
  return max;
}

function regionLabel(regionId, primary, labels) {
  const key = primary || musclesForRegion(regionId)[0];
  if (!key) return '';
  return labels[key] || key.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

/**
 * One restored anatomical figure for the interactive Training map.
 *
 * @param {{
 *   view?: 'front'|'back',
 *   intensities?: Record<string, number>,
 *   selected?: string|null,
 *   interactive?: boolean,
 *   labels?: Record<string, string>,
 *   valueText?: Record<string, string>,
 *   ariaLabel?: string,
 *   figureClass?: string,
 *   decorative?: boolean,
 * }} [options]
 */
export function anatomyFigureHTML(options = {}) {
  const view = options.view === 'back' ? 'back' : 'front';
  const defs = view === 'back' ? BODY_BACK_PATHS : BODY_FRONT_PATHS;
  const viewBox = view === 'back' ? '35 0 34 95' : '0 0 34 95';
  const intensities = options.intensities || {};
  const labels = options.labels || {};
  const valueText = options.valueText || {};
  const selected = options.selected || null;
  const interactive = options.interactive === true;
  const decorative = options.decorative === true;

  const pathMarkup = (withGroups) => defs.map(({ id, path }) => {
    const primary = PRIMARY_BY_REGION[id] || null;
    const heat = anatomyHeatClass(regionIntensity(id, intensities));
    const isSelected = selected && musclesForRegion(id).includes(selected);
    const label = primary ? regionLabel(id, primary, labels) : '';
    const value = primary ? valueText[primary] || '' : '';
    const title = label ? `<title>${esc(value ? `${label}: ${value}` : label)}</title>` : '';
    if (!withGroups) {
      return `<path class="${heat}" d="${path}">${title}</path>`;
    }
    const pathClass = `an-region ${heat}${isSelected ? ' is-selected' : ''}`;
    const groupClass = `an-muscle${interactive ? ' an-muscle--action' : ''}${isSelected ? ' is-selected' : ''}`;
    const attrs = primary
      ? ` data-muscle="${esc(primary)}" data-region="${esc(id)}"${interactive ? ` data-pg-anatomy-muscle="${esc(primary)}"` : ''}`
      : '';
    return `<g class="${groupClass}"${attrs}>${title}<path class="${pathClass}" d="${path}"></path></g>`;
  }).join('');

  if (decorative) {
    return `<svg viewBox="${viewBox}" aria-hidden="true" focusable="false">${pathMarkup(false)}</svg>`;
  }

  const label = options.ariaLabel || `${view === 'back' ? 'Rear' : 'Front'} anatomical training map`;
  const a11yLabel = interactive ? `${label}. Use the muscle selector to choose a region.` : label;
  // Preserve an addressable group for every canonical muscle even where the
  // original 89-region artwork shares a shape (brachialis is shown by biceps).
  const missingGroups = interactive
    ? ANATOMY_MUSCLE_KEYS.filter((key) => !Object.prototype.hasOwnProperty.call(REGION_PRIMARY_MUSCLE, key))
      .map((key) => `<g class="an-muscle an-muscle--action${selected === key ? ' is-selected' : ''}" data-muscle="${esc(key)}" data-pg-anatomy-muscle="${esc(key)}"></g>`).join('')
    : '';
  return `<svg viewBox="${viewBox}" class="anatomy-svg anatomy-svg--${view}${options.figureClass ? ` ${esc(options.figureClass)}` : ''}"
    role="img" aria-label="${esc(a11yLabel)}" focusable="false">${pathMarkup(true)}${missingGroups}</svg>`;
}
