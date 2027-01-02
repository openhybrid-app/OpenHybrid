// @ts-check
// =============================================================================
// ICON SET (js/ui/icons.js)
//
// One restrained inline-SVG stroke set that replaces emoji on the premium chrome
// (bottom nav + Insights hub). 24×24, currentColor, 2px round strokes — so icons
// inherit the surrounding text colour and read as one system instead of the
// multicoloured emoji grab-bag. Static surfaces mark a span with
// `data-icon="name"` and call paintIcons() once on boot; dynamic surfaces can
// call icon(name) directly in their template strings.
// =============================================================================

// Path bodies only (the <svg> wrapper is shared). Kept deliberately geometric
// and simple so every glyph renders crisply at 24px and reads at a glance.
const PATHS = Object.freeze({
  home:      '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/>',
  dumbbell:  '<path d="M6.5 7v10M17.5 7v10M4 9.5v5M20 9.5v5M6.5 12h11"/>',
  chart:     '<path d="M4 20h16"/><path d="M7.5 20v-5M12 20V8M16.5 20v-8"/>',
  clipboard: '<rect x="5" y="4.5" width="14" height="16" rx="2"/><path d="M9 4.5a3 3 0 0 1 6 0"/><path d="M9 11h6M9 15h4"/>',
  gauge:     '<path d="M4 16.5a8 8 0 1 1 16 0"/><path d="M12 16.5 16 11"/>',
  activity:  '<path d="M3 12h4l2.5-7 5 14 2.5-7H21"/>',
  heart:     '<path d="M12 20s-7-4.6-9-9.2A4.6 4.6 0 0 1 12 6a4.6 4.6 0 0 1 9 4.8C19 15.4 12 20 12 20z"/>',
  mail:      '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.8 7.2 8.2 5.8 8.2-5.8"/>',
  bug:       '<rect x="7" y="7" width="10" height="12" rx="5"/><path d="M9 4l2 3M15 4l-2 3M3 10.5h4M17 10.5h4M4 16h3M17 16h3"/>',
  shield:    '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/>',
  bell:      '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 19a2 2 0 0 0 4 0"/>',
  book:      '<path d="M5 5a2 2 0 0 1 2-2h12v15H7a2 2 0 0 0-2 2z"/><path d="M5 5v13"/>',
  clock:     '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  calendar:  '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3.5v3M16 3.5v3"/>',
  history:   '<path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>',
  info:      '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.1"/>',
  gear:      '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  scale:     '<path d="M4 20h16"/><path d="M12 4v16"/><path d="M7.5 8h9l-2.2 5H9.7z"/>',
  sparkle:   '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
  plus:      '<path d="M12 5v14M5 12h14"/>',
  copy:      '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  folder:    '<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  tag:       '<path d="M4 4h6l10 10-6 6L4 10z"/><circle cx="8" cy="8" r="1.2"/>',
  link:      '<path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.1-2.1a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M13.5 10.5a4 4 0 0 0-5.7 0l-2.1 2.1a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
  user:      '<circle cx="12" cy="8" r="3.5"/><path d="M5.5 20a6.5 6.5 0 0 1 13 0"/>',
  sliders:   '<path d="M4 7h8M18 7h2M4 17h2M10 17h10"/><circle cx="15" cy="7" r="2.2"/><circle cx="7" cy="17" r="2.2"/>',
  search:    '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 4.5 4.5"/>',
  bookmark:  '<path d="M6 4h12v17l-6-4-6 4z"/>',
  download:  '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  trophy:    '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 5H5v2a3 3 0 0 0 3 3M16 5h3v2a3 3 0 0 1-3 3M12 13v4M9 21h6"/>',
  // Program-modality marks (used on cover art).
  bolt:      '<path d="M13 3 5 13h5l-2 8 9-11h-5l1-7z"/>',
  flame:     '<path d="M12 22a6 6 0 0 0 6-6c0-4-3-6.5-4.5-9.5C13 8 11.5 9 11 11c-1-.5-1.5-1.5-1.5-3C7.5 10 6 13 6 16a6 6 0 0 0 6 6z"/>',
  run:       '<circle cx="14" cy="5" r="2"/><path d="M6.5 21l3-6 3.5 2 1.5 4M9.5 15l-1.5-4 4-3 3 3 2.5.5"/>',
  walk:      '<circle cx="13" cy="4.5" r="1.8"/><path d="M11 8l-2 4 3 2 1 5M9 12l-3 1-2 4M12 14l3-3 3 1"/>',
  moon:      '<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4a8.5 8.5 0 1 0 11.5 11.5z"/>',
  seed:      '<path d="M12 21v-7"/><path d="M12 14c0-3 2-5 5-5 0 3-2 5-5 5z"/><path d="M12 16c0-3-2-5-5-5 0 3 2 5 5 5z"/>',
  shuffle:   '<path d="M4 7h3l10 10h3M4 17h3L17 7h3"/><path d="M17 4l3 3-3 3M17 14l3 3-3 3"/>',
  mountain:  '<path d="M3 20 10 7l4 6.5 2-3 5 9.5z"/>',
  trash:     '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>',
  // Studio 2.0 control/system glyphs.
  pause:     '<path d="M8 5v14M16 5v14"/>',
  play:      '<path d="M8 5l11 7-11 7z"/>',
  share:     '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>',
  edit:      '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  alert:     '<path d="M12 4 3.5 19h17z"/><path d="M12 9v5M12 17v.2"/>',
  'map-pin': '<path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  timer:     '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M9 3h6M12 3v2"/>',
  utensils:  '<path d="M6 3v8a2 2 0 0 0 4 0V3M8 11v10M17 3c-2 0-3 2-3 5s1 4 3 4v9"/>',
  droplet:   '<path d="M12 3s6 6.2 6 11a6 6 0 0 1-12 0c0-4.8 6-11 6-11z"/>',
  sun:       '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  more:      '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  filter:    '<path d="M4 5h16l-6 7v5l-4 2v-7z"/>',
  stop:      '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  watch:     '<circle cx="12" cy="12" r="6"/><path d="M12 9v3l2 1.5M9.5 3h5M12 3v3M9.5 21h5M12 18v3"/>',
  // V7 Home/Train navigation and disclosure glyphs.
  'chevron-left': '<path d="m14 6-6 6 6 6"/>',
  'chevron-right': '<path d="m10 6 6 6-6 6"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  'chevron-up': '<path d="m6 15 6-6 6 6"/>',
  'arrow-right': '<path d="M4 12h15"/><path d="m13 6 6 6-6 6"/>',
  'check': '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8 0-.8-.5-1.2-.5-2 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4c0-4.7-4.1-8.5-9-8.5Z"/><circle cx="7.5" cy="11.5" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="8.5" r="1"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v4h4"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m5 17 5-4 3.5 2.5L17 12l3 3"/>',
});

/**
 * One inline SVG icon string. Inherits colour (currentColor) and sizes to `size`.
 * @param {string} name
 * @param {{size?:number, cls?:string}} [opts]
 */
export function icon(name, { size = 24, cls = '' } = {}) {
  const body = PATHS[name];
  if (!body) return '';
  return `<svg class="ic${cls ? ' ' + cls : ''}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/** The same glyph as a DOM node, for surfaces built with textContent (no HTML sinks). */
export function iconNode(name, { size = 24, cls = '' } = {}) {
  const body = PATHS[name];
  if (!body || typeof document === 'undefined') return null;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', `ic${cls ? ` ${cls}` : ''}`);
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = body; // static glyph path from the allowlisted PATHS map
  return svg;
}

// Fill every [data-icon] span under `root` with its glyph. Idempotent — safe to
// call again after DOM changes (skips spans already painted).
export function paintIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => {
    const name = el.getAttribute('data-icon');
    if (!name || el.firstElementChild) return;
    const svg = icon(name);
    if (svg) el.innerHTML = svg;
  });
}
