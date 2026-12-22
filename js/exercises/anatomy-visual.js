// @ts-check
// =============================================================================
// EXERCISE ANATOMY ILLUSTRATION (js/exercises/anatomy-visual.js)
//
// Original smooth SVG anatomy figures drawn for Exercise Library 2.1. They are
// authored here (no competitor artwork, no external assets) and rendered with
// CSS tokens so light/dark themes and selected/primary/secondary/supporting
// states stay consistent. The older licensed body map remains the Progress
// heatmap; this illustration owns exercise discovery and exercise detail.
// =============================================================================

/**
 * Smooth silhouette + discrete muscle shapes in a 200 × 440 coordinate space.
 * Paths are written for the left side of the figure; `mirror` draws the
 * mirrored right side with the same canonical muscle key.
 *
 * @typedef {{ key: string, paths: string[], mirror?: boolean, detail?: string[] }} AnatomyRegion
 */

/** @type {ReadonlyArray<AnatomyRegion>} */
export const FRONT_REGIONS = Object.freeze([
  {
    key: 'upper_chest', mirror: true,
    paths: ['M78 86 C84 80 92 76 99 76 L99 94 C92 95 85 98 80 103 C75 104 71 99 73 94 C74 90 76 88 78 86 Z'],
  },
  {
    key: 'chest', mirror: true,
    paths: ['M74 98 C82 93 92 92 99 94 L99 127 C91 133 81 133 72 127 C66 120 66 106 74 98 Z'],
    detail: ['M75 111 C82 115 91 117 99 116'],
  },
  {
    key: 'front_delts', mirror: true,
    paths: ['M70 83 C64 84 59 89 57 97 C56 106 61 114 68 117 C74 114 79 108 80 99 C79 91 76 86 70 83 Z'],
  },
  {
    key: 'side_delts', mirror: true,
    paths: ['M58 86 C51 89 47 98 46 110 C45 120 48 127 53 129 C58 123 61 113 61 101 C61 95 60 90 58 86 Z'],
  },
  {
    key: 'biceps', mirror: true,
    paths: ['M57 123 C51 127 48 138 49 150 C50 161 54 171 59 178 C64 171 66 158 65 144 C64 133 61 127 57 123 Z'],
  },
  {
    key: 'brachialis', mirror: true,
    paths: ['M50 143 C48 153 49 164 54 173 C56 164 56 152 55 143 Z'],
  },
  {
    key: 'forearms', mirror: true,
    paths: ['M43 177 C38 190 35 206 36 221 C38 231 43 237 48 239 C50 225 52 206 55 187 C52 181 48 178 43 177 Z'],
    detail: ['M45 190 C41 204 40 218 42 229'],
  },
  {
    key: 'core', mirror: false,
    paths: [
      'M83 132 C87 129 93 129 98 132 L98 195 C93 199 87 199 82 195 Z',
      'M102 132 C107 129 113 129 117 132 L118 195 C113 199 107 199 102 195 Z',
      'M78 148 C73 156 72 170 75 184 C77 191 79 195 82 197 L80 166 Z',
      'M122 148 C127 156 128 170 125 184 C123 191 121 195 118 197 L120 166 Z',
    ],
    detail: [
      'M84 144 C89 146 93 146 98 144', 'M84 159 C89 161 93 161 98 159',
      'M84 174 C89 176 93 176 98 174', 'M102 144 C107 146 111 146 116 144',
      'M102 159 C107 161 111 161 116 159', 'M102 174 C107 176 111 176 116 174',
      'M100 132 L100 197',
    ],
  },
  {
    key: 'quads', mirror: true,
    paths: ['M82 240 C72 244 66 258 64 279 C62 301 66 323 76 343 C81 346 85 341 87 332 C91 312 91 286 90 262 C89 250 87 242 82 240 Z'],
    detail: ['M78 252 C74 276 74 304 80 328'],
  },
  {
    key: 'adductors', mirror: true,
    paths: ['M91 246 C88 258 87 274 88 293 C89 310 92 322 96 329 L99 327 L99 256 C96 250 93 246 91 246 Z'],
  },
  {
    key: 'calves', mirror: true,
    paths: ['M81 348 C73 354 69 368 69 384 C70 397 75 407 82 411 C88 405 92 391 91 373 C90 361 86 351 81 348 Z'],
    detail: ['M82 362 C81 376 81 390 83 402'],
  },
]);

/** @type {ReadonlyArray<AnatomyRegion>} */
export const BACK_REGIONS = Object.freeze([
  {
    key: 'traps', mirror: true,
    paths: ['M82 61 C88 58 94 58 99 61 L99 86 C92 86 85 83 79 78 C75 73 76 66 82 61 Z'],
  },
  {
    key: 'upper_back', mirror: true,
    paths: ['M80 87 C86 84 93 84 99 87 L99 124 C92 126 83 123 76 117 C70 111 70 99 80 87 Z'],
    detail: ['M84 95 C88 99 93 101 99 102', 'M82 106 C87 110 93 112 99 113'],
  },
  {
    key: 'lats', mirror: true,
    paths: ['M75 103 C68 117 66 138 70 158 C74 173 83 183 93 189 L96 158 L99 126 C92 116 84 108 75 103 Z'],
  },
  {
    key: 'rear_delts', mirror: true,
    paths: ['M71 82 C64 84 58 91 57 101 C57 111 63 119 70 121 C76 117 80 109 80 99 C79 90 76 85 71 82 Z'],
  },
  {
    key: 'triceps', mirror: true,
    paths: ['M56 119 C50 127 47 140 48 153 C49 165 53 173 59 179 C64 171 66 157 64 141 C62 129 60 123 56 119 Z'],
    detail: ['M54 134 C52 147 53 160 57 170'],
  },
  {
    key: 'forearms', mirror: true,
    paths: ['M43 177 C38 190 35 206 36 221 C38 231 43 237 48 239 C50 225 52 206 55 187 C52 181 48 178 43 177 Z'],
    detail: ['M45 190 C41 204 40 218 42 229'],
  },
  {
    key: 'erectors', mirror: true,
    paths: ['M90 111 C93 107 97 107 99 110 L99 207 C96 212 92 211 89 205 C87 186 87 160 89 138 C90 128 90 118 90 111 Z'],
  },
  {
    key: 'glutes', mirror: true,
    paths: ['M76 213 C82 207 92 207 99 213 L99 253 C93 259 83 258 75 250 C67 240 68 224 76 213 Z'],
    detail: ['M88 214 C82 224 82 240 88 250'],
  },
  {
    key: 'hamstrings', mirror: true,
    paths: ['M79 254 C73 272 70 294 72 315 C74 333 80 346 86 351 C91 342 95 324 97 304 C98 282 96 265 92 255 C88 252 83 252 79 254 Z'],
    detail: ['M84 264 C80 282 79 306 84 330'],
  },
  {
    key: 'calves', mirror: true,
    paths: ['M79 351 C71 359 67 375 69 391 C71 403 76 411 82 413 C88 406 92 393 92 377 C92 363 86 353 79 351 Z'],
    detail: ['M83 364 C82 378 82 392 84 404'],
  },
  {
    key: 'adductors', mirror: true,
    paths: ['M94 251 C92 266 92 282 95 297 L99 318 L99 252 Z'],
  },
]);

const FRONT_SILHOUETTE = 'M100 8 C88 8 80 17 80 29 C80 41 87 50 94 53 L94 61 C84 64 73 69 64 77 C55 85 51 97 48 113 L38 177 C36 191 37 208 41 218 C44 226 50 226 53 218 L61 179 L67 158 L68 204 C66 220 64 236 64 250 L61 318 C59 344 57 370 60 392 C58 404 56 416 58 424 C62 430 72 430 78 424 C82 416 84 402 88 386 L96 338 C98 324 99 310 100 298 C101 310 102 324 104 338 L112 386 C116 402 118 416 122 424 C128 430 138 430 142 424 C144 416 142 404 140 392 C143 370 141 344 139 318 L136 250 C136 236 134 220 132 204 L133 158 L139 179 L148 218 C150 226 156 226 159 218 C163 208 164 191 162 177 L152 113 C149 97 145 85 136 77 C127 69 116 64 106 61 L106 53 C113 50 120 41 120 29 C120 17 112 8 100 8 Z';

const BACK_SILHOUETTE = 'M100 8 C88 8 80 17 80 29 C80 41 87 50 94 53 L94 61 C84 64 73 69 64 77 C55 85 51 97 48 113 L38 177 C36 191 37 208 41 218 C44 226 50 226 53 218 L61 179 L67 158 L68 204 C66 220 64 236 64 250 L61 318 C59 344 57 370 60 392 C58 404 56 416 58 424 C62 430 72 430 78 424 C82 416 84 402 88 386 L96 338 C98 324 99 310 100 298 C101 310 102 324 104 338 L112 386 C116 402 118 416 122 424 C128 430 138 430 142 424 C144 416 142 404 140 392 C143 370 141 344 139 318 L136 250 C136 236 134 220 132 204 L133 158 L139 179 L148 218 C150 226 156 226 159 218 C163 208 164 191 162 177 L152 113 C149 97 145 85 136 77 C127 69 116 64 106 61 L106 53 C113 50 120 41 120 29 C120 17 112 8 100 8 Z';

/** @param {string} value */
function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * Render one original anatomical figure.
 *
 * @param {{
 *   view?: 'front'|'back',
 *   mode?: 'browse'|'detail'|'disabled',
 *   primary?: string[],
 *   secondary?: string[],
 *   supporting?: string[],
 *   selected?: string|null,
 *   interactive?: boolean,
 *   labels?: Record<string,string>,
 *   valueText?: Record<string,string>,
 *   ariaLabel?: string,
 *   figureClass?: string,
 *   decorative?: boolean,
 * }} [options]
 */
export function anatomyFigureHTML(options = {}) {
  const view = options.view === 'back' ? 'back' : 'front';
  const regions = view === 'back' ? BACK_REGIONS : FRONT_REGIONS;
  const silhouettes = view === 'back' ? BACK_SILHOUETTE : FRONT_SILHOUETTE;
  const primary = new Set(options.primary || []);
  const secondary = new Set(options.secondary || []);
  const supporting = new Set(options.supporting || []);
  const selected = options.selected || null;
  const interactive = options.interactive === true;
  const decorative = options.decorative === true;
  const labels = options.labels || {};
  const valueText = options.valueText || {};

  const shapeMarkup = (region) => {
    const key = region.key;
    const classes = ['anv-muscle', `anv-${key}`];
    if (primary.has(key)) classes.push('is-primary');
    else if (secondary.has(key)) classes.push('is-secondary');
    else if (supporting.has(key)) classes.push('is-supporting');
    if (selected && key === selected) classes.push('is-selected');
    const label = labels[key] || key.replaceAll('_', ' ');
    const value = valueText[key] || '';
    const attrs = interactive
      ? ` data-pg-anatomy-muscle="${esc(key)}" role="button" tabindex="0" aria-label="${esc(value ? `${label}: ${value}` : label)}"`
      : '';
    const paths = region.paths.map((d) => `<path class="anv-shape" d="${d}" vector-effect="non-scaling-stroke"/>`).join('');
    const details = (region.detail || []).map((d) => `<path class="anv-detail-line" d="${d}" vector-effect="non-scaling-stroke"/>`).join('');
    const mirrored = region.mirror
      ? `<g transform="translate(200 0) scale(-1 1)">${region.paths.map((d) => `<path class="anv-shape" d="${d}" vector-effect="non-scaling-stroke"/>`).join('')}${(region.detail || []).map((d) => `<path class="anv-detail-line" d="${d}" vector-effect="non-scaling-stroke"/>`).join('')}</g>`
      : '';
    return `<g class="${classes.join(' ')}" data-muscle="${esc(key)}" data-view="${view}"${attrs}>
      <title>${esc(value ? `${label}: ${value}` : label)}</title>
      ${paths}${details}${mirrored}
    </g>`;
  };

  const body = decorative
    ? `<path class="anv-silhouette" d="${silhouettes}" vector-effect="non-scaling-stroke"/>${regions.map((region) => `<g class="anv-muscle" data-muscle="${esc(region.key)}">${region.paths.map((d) => `<path class="anv-shape" d="${d}" vector-effect="non-scaling-stroke"/>`).join('')}${region.mirror ? `<g transform="translate(200 0) scale(-1 1)">${region.paths.map((d) => `<path class="anv-shape" d="${d}" vector-effect="non-scaling-stroke"/>`).join('')}</g>` : ''}</g>`).join('')}`
    : `<path class="anv-silhouette" d="${silhouettes}" vector-effect="non-scaling-stroke"/>${regions.map(shapeMarkup).join('')}`;

  if (decorative) {
    return `<svg viewBox="0 0 200 440" class="anv-svg anv-svg--${view} ${options.figureClass ? esc(options.figureClass) : ''}" aria-hidden="true" focusable="false">${body}</svg>`;
  }
  const label = options.ariaLabel || `${view === 'back' ? 'Rear' : 'Front'} anatomical muscle map`;
  const a11y = interactive ? `${label}. Select a muscle region or use the muscle selector.` : label;
  return `<svg viewBox="0 0 200 440" class="anv-svg anv-svg--${view}${options.figureClass ? ` ${esc(options.figureClass)}` : ''}" role="img" aria-label="${esc(a11y)}" focusable="false">${body}</svg>`;
}
