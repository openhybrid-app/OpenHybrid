#!/usr/bin/env node
// =============================================================================
// APP ICON GENERATOR
//
// Source: assets/brand/icon.svg — two lanes forming an H (steel + cyan) joined
// by a lime running lane. Renders every launcher/web/social size from the vector
// so small icons stay crisp and the adaptive-foreground layer keeps its safe
// zone.
//
// Produces, all from the one vector:
//   • icon-192 / icon-512 / icon-maskable-512  (manifest, precached)
//   • favicon.svg + favicon-32.png + favicon.ico  (browser tab; the .ico is what
//     a browser requests when nothing else resolves, so shipping it removes a
//     404 from every cold load)
//   • apple-touch-icon.png (180px, opaque — iOS applies its own corner mask)
//   • assets/brand/og-image.png (1200×630 social card)
//   • the Android launcher + adaptive foreground
//
// Run: node scripts/generate-icons.mjs
// =============================================================================
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { encodeIco } from './lib/ico.mjs';
import { SITE_NAME, SITE_ORIGIN } from '../js/site.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = path.join(ROOT, 'assets', 'brand', 'icon.svg');
const source = await readFile(SOURCE, 'utf8');
const marked = source.match(/<g>([\s\S]*?)<\/g>/);
if (!marked) throw new Error('assets/brand/icon.svg must contain one <g> mark');
const MARK = marked[1];

/** The brand background. Never a literal in CSS; this is artwork, not chrome. */
const BRAND_BG = '#070a12';

function svg(mode) {
  const background = mode === 'foreground'
    ? ''
    : mode === 'round'
      ? `<circle cx="512" cy="512" r="512" fill="${BRAND_BG}"/>`
      : mode === 'rounded'
        // A favicon is drawn at 16px against both light and dark browser chrome,
        // so it needs its own background and softer corners to read as a tile.
        ? `<rect width="1024" height="1024" rx="180" fill="${BRAND_BG}"/>`
        : `<rect width="1024" height="1024" fill="${BRAND_BG}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
    ${background}<g>${MARK}</g>
  </svg>`;
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1 });

/** Screenshot the mark at one size, without touching the filesystem. */
async function shot(size, mode) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<!doctype html><style>
    html, body { margin: 0; background: transparent; }
    svg { display: block; width: ${size}px; height: ${size}px; }
  </style>${svg(mode)}`);
  return page.screenshot({
    omitBackground: mode !== 'full',
    clip: { x: 0, y: 0, width: size, height: size },
  });
}

async function render(size, mode, output) {
  const buffer = await shot(size, mode);
  await writeFile(output, buffer);
  console.log(`  ${path.relative(ROOT, output)}  ${size}×${size}  ${mode}`);
}

/**
 * The social card. Committed artwork, not a runtime surface: the app has no
 * remote scripts and no hosted font, so the wordmark uses the platform system
 * font and the card is regenerated deliberately, not on every build.
 */
async function renderSocialCard(output) {
  const width = 1200;
  const height = 630;
  await page.setViewportSize({ width, height });
  await page.setContent(`<!doctype html><style>
    html, body { margin: 0; }
    body {
      width: ${width}px; height: ${height}px;
      background: radial-gradient(120% 120% at 12% 0%, #101b2a 0%, ${BRAND_BG} 62%);
      color: #e2e8f0;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      display: flex; align-items: center; gap: 64px; padding: 0 84px; box-sizing: border-box;
    }
    .mark { width: 300px; height: 300px; flex: none; }
    .mark svg {
      display: block; width: 300px; height: 300px; border-radius: 68px;
      box-shadow: inset 0 0 0 2px rgba(148, 163, 184, 0.16);
    }
    h1 { margin: 0; font-size: 104px; letter-spacing: -2.5px; font-weight: 700; line-height: 1; }
    p { margin: 22px 0 0; font-size: 40px; line-height: 1.25; color: #94a3b8; }
    .rule { width: 132px; height: 8px; border-radius: 4px; margin: 36px 0 26px; background: linear-gradient(90deg, #a3e635, #22d3ee); }
    .domain { font-size: 30px; letter-spacing: 1.2px; color: #94a3b8; text-transform: lowercase; }
  </style>
  <div class="mark">${svg('rounded')}</div>
  <div>
    <h1>${SITE_NAME}</h1>
    <p>Hybrid strength and running.</p>
    <div class="rule"></div>
    <div class="domain">${new URL(SITE_ORIGIN).host}</div>
  </div>`);
  const buffer = await page.screenshot({ clip: { x: 0, y: 0, width, height } });
  await writeFile(output, buffer);
  console.log(`  ${path.relative(ROOT, output)}  ${width}×${height}  social`);
}

try {
  await render(512, 'full', path.join(ROOT, 'icon-512.png'));
  await render(192, 'full', path.join(ROOT, 'icon-192.png'));
  await render(512, 'full', path.join(ROOT, 'icon-maskable-512.png'));

  // Browser tab. The .ico carries the three sizes Windows and legacy browsers
  // ask for; the PNG and the SVG are what current browsers prefer.
  await writeFile(path.join(ROOT, 'favicon.svg'), `${svg('rounded')}\n`);
  console.log('  favicon.svg  1024×1024  vector');
  await render(32, 'full', path.join(ROOT, 'favicon-32.png'));
  const icoImages = [];
  for (const size of [16, 32, 48]) {
    icoImages.push({ size, data: await shot(size, 'full') });
  }
  await writeFile(path.join(ROOT, 'favicon.ico'), encodeIco(icoImages));
  console.log('  favicon.ico  16/32/48');

  await render(180, 'full', path.join(ROOT, 'apple-touch-icon.png'));
  await renderSocialCard(path.join(ROOT, 'assets', 'brand', 'og-image.png'));

  const densities = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
  for (const [density, size] of Object.entries(densities)) {
    await render(size, 'full', path.join(ROOT, 'android/app/src/main/res', `mipmap-${density}`, 'ic_launcher.png'));
    await render(size, 'round', path.join(ROOT, 'android/app/src/main/res', `mipmap-${density}`, 'ic_launcher_round.png'));
  }
  // Adaptive foreground: 108dp canvas, transparent, mark inside the 66dp safe zone.
  await render(432, 'foreground', path.join(ROOT, 'android/app/src/main/res/drawable/ic_launcher_foreground.png'));
} finally {
  await browser.close();
}

console.log('Icons generated from assets/brand/icon.svg');
