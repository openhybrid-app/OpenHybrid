// @ts-check
// =============================================================================
// BODY HEAT MAP — the visual half of the session muscle model
//
// The geometry lives in body-paths.js (static Apache-2.0 path data). This module
// decides the heat class for every region and renders the front/back pair.
//
// The shade is RELATIVE: it is the muscle's share of the hardest-trained muscle
// in that session/week/period. A caption says so; the legend therefore reads
// Less → Most, never "heavy", which would imply absolute effort. The group label
// names the hardest-trained muscles (the accessible equivalent); Home's session
// summary adds text chips beside it.
//
// Attribution lives in NOTICE.md (shipped with the app) and Settings → About →
// Licences. The map deliberately carries no per-card credit line.
//
// No external image is loaded, so the map works offline and in the Android APK.
// =============================================================================
import { BODY_FRONT_PATHS, BODY_BACK_PATHS } from './body-paths.js';
import { MUSCLE_REGIONS } from './session-muscles.js';
import { escapeHtml } from '../util.js';

const HEAT_BUCKETS = Object.freeze([
  { min: 0.82, className: 'bm-h4', level: 4 },
  { min: 0.58, className: 'bm-h3', level: 3 },
  { min: 0.34, className: 'bm-h2', level: 2 },
  { min: 0.01, className: 'bm-h1', level: 1 },
]);

/**
 * @param {number} intensity 0..1
 * @returns {string}
 */
export function bodyHeatClass(intensity) {
  const value = Number(intensity) || 0;
  for (const bucket of HEAT_BUCKETS) {
    if (value >= bucket.min) return bucket.className;
  }
  return 'bm-base';
}

/**
 * The same classification as a number, for canvas (the share image).
 * @param {number} intensity
 * @returns {0|1|2|3|4}
 */
export function bodyHeatLevel(intensity) {
  const value = Number(intensity) || 0;
  for (const bucket of HEAT_BUCKETS) {
    if (value >= bucket.min) return /** @type {0|1|2|3|4} */ (bucket.level);
  }
  return 0;
}

/** The static geometry, exported so the canvas renderer uses the same paths. */
export const BODY_MAP_VIEWS = Object.freeze({
  front: { viewBox: '0 0 34 95', paths: BODY_FRONT_PATHS },
  back: { viewBox: '35 0 34 95', paths: BODY_BACK_PATHS },
});

/**
 * Region → the strongest muscle that maps to it, so a region can carry a title
 * instead of being an anonymous shape. Muscles arrive hardest-trained first, so
 * the first writer wins.
 * @param {import('./session-muscles.js').SessionMuscles} muscles
 */
function regionTitles(muscles) {
  /** @type {Record<string, string>} */
  const titles = {};
  for (const muscle of muscles.muscles || []) {
    for (const region of MUSCLE_REGIONS[muscle.id] || []) {
      if (!titles[region]) titles[region] = muscle.label;
    }
  }
  return titles;
}

/**
 * @param {ReadonlyArray<{ id: string, path: string }>} defs
 * @param {Record<string, number>} regions
 * @param {Record<string, string>} [titles]
 * @returns {string}
 */
function pathMarkup(defs, regions, titles = {}) {
  return defs.map(({ id, path }) => {
    const title = titles[id] ? `<title>${escapeHtml(titles[id])}</title>` : '';
    return `<path class="${bodyHeatClass(regions[id] || 0)}" d="${path}">${title}</path>`;
  }).join('');
}

/**
 * Canvas layers for the shared workout image: the same paths and the same heat
 * levels as the SVG, without duplicating the classifier.
 * @param {import('./session-muscles.js').SessionMuscles|null|undefined} muscles
 * @returns {{ front: Array<{ d: string, level: number }>, back: Array<{ d: string, level: number }> }|null}
 */
export function bodyMapLayers(muscles) {
  if (!muscles?.hasData) return null;
  const layer = (defs) => defs.map(({ id, path }) => ({
    d: path,
    level: bodyHeatLevel(muscles.regions[id] || 0),
  }));
  return { front: layer(BODY_FRONT_PATHS), back: layer(BODY_BACK_PATHS) };
}

/**
 * @param {import('./session-muscles.js').SessionMuscles|null|undefined} muscles
 * @param {{ label?: string, caption?: string }} [options]
 * @returns {string} empty when the session has no mapped working sets
 */
export function muscleHeatmapHTML(muscles, options = {}) {
  if (!muscles?.hasData) return '';
  const top = muscles.top.map((muscle) => muscle.label);
  const label = options.label || 'Muscles worked';
  const spoken = top.length ? `${label}: ${top.join(', ')}` : label;
  const titles = regionTitles(muscles);
  const caption = options.caption
    ? `<p class="session-map__caption">${escapeHtml(options.caption)}</p>`
    : '';
  return `<div class="session-map" role="group" aria-label="${escapeHtml(spoken)}">
    <div class="session-map__views">
      <div class="session-map__view">
        <span class="session-map__label" aria-hidden="true">Front</span>
        <svg viewBox="0 0 34 95" aria-hidden="true" focusable="false">
          ${pathMarkup(BODY_FRONT_PATHS, muscles.regions, titles)}
        </svg>
      </div>
      <div class="session-map__view">
        <span class="session-map__label" aria-hidden="true">Back</span>
        <svg viewBox="35 0 34 95" aria-hidden="true" focusable="false">
          ${pathMarkup(BODY_BACK_PATHS, muscles.regions, titles)}
        </svg>
      </div>
    </div>
    <div class="session-map__legend" aria-hidden="true">
      <span><i class="bm-swatch bm-h1"></i>Less</span>
      <span><i class="bm-swatch bm-h2"></i>Some</span>
      <span><i class="bm-swatch bm-h3"></i>More</span>
      <span><i class="bm-swatch bm-h4"></i>Most</span>
    </div>
    ${caption}
  </div>`;
}
