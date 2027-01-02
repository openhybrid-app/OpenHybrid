// @ts-check
// =============================================================================
// STUDIO 3.0 — original inline artwork for launcher icons and seasonal themes
// No third-party or copied artwork. Every asset is bundled/local, CSP-safe SVG.
// =============================================================================
import { escapeHtml } from '../util.js';

/** Icon palette primitives (original artwork; skipped by the colour-literal guard). */
export const STUDIO3_ICON_ART = Object.freeze({
  original: { bg: '#2bbfa1', bg2: '#229b85', bar: '#06211b', diag: '#f0fff9' },
  studio: { bg: '#f1eee5', bg2: '#e4dfd2', bar: '#17211d', diag: '#0b7d6b' },
  midnight: { bg: '#0b1526', bg2: '#101f36', bar: '#eef6ff', diag: '#6cb3ff' },
  arctic: { bg: '#e7f4fa', bg2: '#d3eaf5', bar: '#0c3146', diag: '#1b8fbf' },
  'signature-teal': { bg: '#087d6d', bg2: '#066356', bar: '#ffffff', diag: '#baf5e8' },
  'performance-blue': { bg: '#1c67c9', bg2: '#1553a8', bar: '#ffffff', diag: '#b6d9ff' },
  stealth: { bg: '#121514', bg2: '#181d1b', bar: '#59635f', diag: '#8b9995' },
  christmas: { bg: '#0d3a2a', bg2: '#0a2e21', bar: '#f6efe1', diag: '#d64e60' },
  halloween: { bg: '#151214', bg2: '#1d171a', bar: '#ff8a2a', diag: '#f0c04e' },
  newyear: { bg: '#101a35', bg2: '#0a1228', bar: '#f6efdc', diag: '#e7b54e' },
  easter: { bg: '#efe6f8', bg2: '#e2d4f2', bar: '#2e2450', diag: '#5c9b79' },
  birthday: { bg: '#4a1d3c', bg2: '#35142b', bar: '#fbeaf3', diag: '#f3b46b' },
});

let iconUid = 0;

function iconExtras(id, mono) {
  if (mono) return '';
  switch (id) {
    case 'studio': return '<rect x="7" y="7" width="94" height="94" rx="24" fill="none" stroke="#17211d" stroke-width="1.5" opacity=".14"/>';
    case 'midnight': return '<circle cx="82" cy="27" r="5" fill="#6cb3ff" opacity=".85"/><circle cx="72" cy="20" r="1.5" fill="#eef6ff" opacity=".8"/><circle cx="88" cy="39" r="1.2" fill="#eef6ff" opacity=".55"/>';
    case 'arctic': return '<path d="M27 28v12M21 34h12M23.5 30.5l7 7M30.5 30.5l-7 7" stroke="#1b8fbf" stroke-width="2" stroke-linecap="round" opacity=".8"/>';
    case 'signature-teal': return '<rect x="7" y="7" width="94" height="94" rx="24" fill="none" stroke="#baf5e8" stroke-width="1.6" opacity=".42"/><circle cx="82" cy="27" r="3" fill="#baf5e8" opacity=".9"/>';
    case 'performance-blue': return '<path d="M20 28h12M16 35h12M70 80h20M76 87h20" stroke="#b6d9ff" stroke-width="2" stroke-linecap="round" opacity=".8"/>';
    case 'stealth': return '<path d="M23 25l7 7-7 7M85 69l-7 7 7 7" fill="none" stroke="#8b9995" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".65"/>';
    case 'christmas': return '<path d="M79 20l2.2 5 5 2.2-5 2.2L79 35l-2.2-5.6-5-2.2 5-2.2L79 20Z" fill="#f2cd6b"/><path d="M25 29l3-8 3 8h-2l3 7H21l3-7h-2Z" fill="#f6efe1" opacity=".9" transform="translate(-2 2)"/><circle cx="27" cy="27" r="2.1" fill="#d64e60"/><circle cx="31" cy="75" r="1.7" fill="#f4efe4" opacity=".8"/><circle cx="81" cy="78" r="1.8" fill="#f4efe4" opacity=".85"/><path d="M79 76l2 4 4 1-4 1-2 4-2-4-4-1 4-1 2-4Z" fill="#f6efe1" opacity=".85"/>';
    case 'halloween': return '<path d="M76 20a9 9 0 1 0 7.5 14.5A7.4 7.4 0 0 1 76 20Z" fill="#f0c04e" opacity=".95"/><path d="M22 74c0-6 5-10 11-10s11 4 11 10c0 2-1 4-3 4h-16c-2 0-3-2-3-4Z" fill="#ff8a2a" opacity=".9"/><path d="M29 63c1-3 3-4 4-3-1 1-2 2-4 3Zm10 0c1-3 3-4 4-3-1 1-2 2-4 3Z" fill="#0d3a2a" opacity=".8"/><path d="M80 79l3 6-4-2-2 4-1-5-4 1 3-4h5Z" fill="#f0c04e" opacity=".85"/>';
    case 'newyear': return '<path d="M78 18l2.4 5.4 5.8.8-4.2 4 1 5.8-5-2.8-5 2.8 1-5.8-4.2-4 5.8-.8L78 18Z" fill="#e7b54e" opacity=".95"/><path d="M22 26l2 4 4 1-4 1-2 4-2-4-4-1 4-1 2-4Zm58 44l1.8 3.6 3.6.9-3.6.9L80 80l-1.8-4.6-3.6-.9 3.6-.9L80 70Z" fill="#f6efdc" opacity=".85"/><circle cx="86" cy="66" r="1.5" fill="#e7b54e"/><circle cx="28" cy="78" r="1.4" fill="#f6efdc" opacity=".7"/>';
    case 'easter': return '<path d="M26 72c8-3 12-11 12-18 0-6-3-11-8-11-4 0-7 3-7 8 0 7 3 14 3 21Zm0 0c-8-3-12-11-12-18 0-6 3-11 8-11 4 0 7 3 7 8 0 7-3 14-3 21Z" fill="#5c9b79" opacity=".85"/><circle cx="82" cy="28" r="4" fill="#b18be0" opacity=".8"/><circle cx="88" cy="40" r="2" fill="#f3d989" opacity=".9"/><path d="M78 74c4-5 10-6 14-3-3 6-9 8-14 3Z" fill="#b18be0" opacity=".75"/>';
    case 'birthday': return '<path d="M24 74h18v12H24zM22 68c3-4 6-4 9 0 3-4 6-4 9 0v4H22v-4Z" fill="#f3b46b" opacity=".95"/><path d="M31 56v10M36 52v14" stroke="#fbeaf3" stroke-width="2" stroke-linecap="round"/><path d="M33 46c2-3 3-6 1-8-3 2-4 5-1 8Z" fill="#fbeaf3"/><circle cx="82" cy="30" r="3" fill="#f3b46b" opacity=".9"/><circle cx="88" cy="46" r="1.8" fill="#fbeaf3" opacity=".8"/><circle cx="76" cy="64" r="2.2" fill="#f3b46b" opacity=".7"/>';
    default: return '';
  }
}

/** Render one original adaptive-style icon as SVG markup. */
export function appIconSvg(id, opts = {}) {
  const art = STUDIO3_ICON_ART[id] || STUDIO3_ICON_ART.original;
  if (opts.mono) {
    return `<svg class="s3-icon-svg" viewBox="0 0 108 108" role="img" aria-label="${escapeHtml(String(id).replace(/-/g, ' '))} monochrome themed icon"><g fill="currentColor"><rect x="38" y="34" width="9" height="40" rx="4.5"/><rect x="61" y="34" width="9" height="40" rx="4.5"/><path d="M45 66 64 43" fill="none" stroke="currentColor" stroke-width="5.4" stroke-linecap="round" opacity=".55"/></g></svg>`;
  }
  const gid = `s3-icon-bg-${String(id).replace(/[^a-z0-9-]/gi, '')}-${++iconUid}`;
  return `<svg class="s3-icon-svg" viewBox="0 0 108 108" role="img" aria-label="${escapeHtml(String(id).replace(/-/g, ' '))} app icon"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${art.bg}"/><stop offset="1" stop-color="${art.bg2}"/></linearGradient></defs><rect width="108" height="108" fill="url(#${gid})"/>${iconExtras(id, false)}<rect x="38" y="34" width="9" height="40" rx="4.5" fill="${art.bar}"/><rect x="61" y="34" width="9" height="40" rx="4.5" fill="${art.bar}"/><path d="M45 66 64 43" fill="none" stroke="${art.diag}" stroke-width="5.4" stroke-linecap="round"/></svg>`;
}

/** Original seasonal ornament/header/illustration SVG fragments (24-unit glyphs or 180×96 illustration). */
export const STUDIO3_SEASON_ART = Object.freeze({
  christmas: {
    ornament: '<path d="M12 2l2.2 4.6L19 8l-4.2 2.1L12 15l-2.2-4.9L5.5 8l4.3-1.4L12 2Z" fill="currentColor"/>',
    header: '<path d="M4 10c8 8 16 8 24 0s16-8 24 0 16 8 24 0" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="16" cy="13" r="2.4" fill="currentColor"/><circle cx="38" cy="14" r="2.4" fill="currentColor"/><circle cx="60" cy="12" r="2.4" fill="currentColor"/>',
    illustration: '<svg viewBox="0 0 180 96" class="s3-season-illus" aria-hidden="true"><rect x="72" y="60" width="36" height="26" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M72 66h36M82 60v6M98 60v6" stroke="currentColor" stroke-width="2"/><path d="M90 22v34M76 42l14-12 14 12M80 52l10-9 10 9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M90 12l1.8 4 4 1.6-4 1.7L90 23l-1.8-3.7-4-1.7 4-1.6L90 12Z" fill="currentColor"/><circle cx="32" cy="34" r="2" fill="currentColor" opacity=".6"/><circle cx="146" cy="28" r="2.4" fill="currentColor" opacity=".6"/><circle cx="128" cy="70" r="1.6" fill="currentColor" opacity=".45"/><circle cx="44" cy="66" r="1.6" fill="currentColor" opacity=".45"/></svg>',
  },
  halloween: {
    ornament: '<path d="M12 3c-3.2 2-4.6 5-4.6 8 0 4 3 7 6.8 7 1.8 0 3.3-.6 4.4-1.6-2.7-.4-4.6-2.6-4.6-5.4 0-2.7 1.5-5 3.8-6.3-.7-1-2.7-1.7-5.8-1.7Z" fill="currentColor"/>',
    header: '<path d="M5 13c10-9 22-9 32 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="2 5"/><circle cx="14" cy="10" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M49 7l2.5 5 5.5.7-4 3.9.9 5.4-4.9-2.6-4.9 2.6.9-5.4-4-3.9 5.5-.7L49 7Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    illustration: '<svg viewBox="0 0 180 96" class="s3-season-illus" aria-hidden="true"><path d="M90 22c-17 0-29 12-29 29 0 4 3 7 7 7h44c4 0 7-3 7-7 0-17-12-29-29-29Z" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M79 20c2-8 19-8 21 0M77 52l8-5-6-5M103 52l-8-5 6-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M76 58c4 4 24 4 28 0" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="34" cy="32" r="2" fill="currentColor" opacity=".5"/><circle cx="148" cy="40" r="2" fill="currentColor" opacity=".5"/></svg>',
  },
  newyear: {
    ornament: '<path d="M12 2l2.5 5.3 5.8.8-4.2 4.1 1 5.8L12 15.3 6.9 18l1-5.8L3.7 8.1l5.8-.8L12 2Z" fill="currentColor"/>',
    header: '<path d="M6 17 17 6M21 22l14-14M39 22l8-8M11 24l4-4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="29" cy="9" r="2.4" fill="currentColor"/><circle cx="13" cy="17" r="1.8" fill="currentColor"/>',
    illustration: '<svg viewBox="0 0 180 96" class="s3-season-illus" aria-hidden="true"><path d="M90 18l6.5 14.5 15.5 2.1-11.3 10.8 2.8 15.6L90 53.4 76.5 61l2.8-15.6L68 34.6l15.5-2.1L90 18Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M90 28v20M82 42h16" stroke="currentColor" stroke-width="2"/><circle cx="38" cy="32" r="2" fill="currentColor" opacity=".55"/><circle cx="142" cy="58" r="2.4" fill="currentColor" opacity=".55"/></svg>',
  },
  easter: {
    ornament: '<path d="M12 21c5-2 7-7 7-11 0-4-2-7-5-7-2.6 0-4.5 2-4.5 4.8 0 4 2.5 8.6 2.5 13.2ZM12 21c-5-2-7-7-7-11 0-4 2-7 5-7 2.6 0 4.5 2 4.5 4.8 0 4-2.5 8.6-2.5 13.2Z" fill="currentColor"/>',
    header: '<path d="M4 15c7-8 14-8 21 0s14 8 21 0 14-8 21 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="14" cy="13" r="2" fill="currentColor"/><circle cx="36" cy="19" r="2" fill="currentColor"/><circle cx="58" cy="13" r="2" fill="currentColor"/>',
    illustration: '<svg viewBox="0 0 180 96" class="s3-season-illus" aria-hidden="true"><ellipse cx="90" cy="54" rx="24" ry="30" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M66 52c8-4 13 4 24 0s13-6 24-1M67 66c8-5 16 1 24-1s14 3 22-1" fill="none" stroke="currentColor" stroke-width="2"/><path d="M90 24c2-8 9-10 13-8-1 6-6 10-13 8Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="38" cy="34" r="5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="144" cy="52" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  },
  birthday: {
    ornament: '<path d="M5 21V13c0-2 3-4 7-4s7 2 7 4v8H5Zm7-13c1-2 3-3 4-2-1 1-2 2-4 2Z" fill="currentColor"/>',
    header: '<path d="M6 18V9c0-2 3-3 6-3s6 1 6 3v9M24 18V6c0-2 3-3 6-3s6 1 6 3v12M42 18v-8c0-2 3-3 6-3s6 1 6 3v8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    illustration: '<svg viewBox="0 0 180 96" class="s3-season-illus" aria-hidden="true"><path d="M68 48h44v30H68zM62 68h56v10H62z" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M74 48v-18M90 48V24M106 48v-18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M74 24c-4-3-6-7-2-8 3-.7 4 3 2 8Zm0 0c4-3 6-7 2-8-3-.7-4 3-2 8Zm16 6c-4-3-6-7-2-8 3-.7 4 3 2 8Zm0 0c4-3 6-7 2-8-3-.7-4 3-2 8Zm16-6c-4-3-6-7-2-8 3-.7 4 3 2 8Zm0 0c4-3 6-7 2-8-3-.7-4 3-2 8Z" fill="currentColor"/></svg>',
  },
});

export function seasonGlyph(seasonId, kind) {
  const art = STUDIO3_SEASON_ART[seasonId] || STUDIO3_SEASON_ART.christmas;
  return art[kind] || '';
}
export function seasonGlyphSvg(seasonId, kind) {
  return `<svg class="s3-season-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${seasonGlyph(seasonId, kind)}</svg>`;
}
