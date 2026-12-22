// =============================================================================
// SITE ORIGIN CONTRACT (tests/site_origin.test.js)
//
// The app is deliberately origin-agnostic: every URL it loads is relative, the
// service worker resolves its precache list against self.location, and routing
// is hash-based. That is what lets one build serve from a GitHub Pages
// sub-path, the Android asset origin and the custom domain without a rebuild.
//
// Three things CANNOT be relative, and they are the only places an origin is
// written down:
//   1. index.html's canonical / Open Graph / Twitter facts, because crawlers do
//      not run JavaScript (so they are literal text, not imported);
//   2. `js/site.js`, the build/test owner of the same values;
//   3. the generated social card.
//
// This test is the ratchet between them: the literals in index.html must agree
// with js/site.js, and no shipped file may reintroduce the old sub-path or a
// root-absolute asset URL (which would break the day the app is served from a
// sub-path again — the Android WebViewAssetLoader origin, for one).
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  LEGACY_ORIGIN_HOSTS,
  SITE_DESCRIPTION,
  SITE_IMAGE_HEIGHT,
  SITE_IMAGE_PATH,
  SITE_IMAGE_WIDTH,
  SITE_NAME,
  SITE_ORIGIN,
} from '../js/site.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');
const index = read('index.html');

/** Value of one <meta> by name/property, or undefined. */
function metaValue(key) {
  const pattern = new RegExp(`<meta\\s+(?:name|property)="${key}"\\s+content="([^"]*)"`, 'g');
  const values = [...index.matchAll(pattern)].map((match) => match[1]);
  return { value: values[0], count: values.length };
}

/** Value of one <link rel="…"> by rel token, or undefined. */
function linkValue(rel) {
  const pattern = new RegExp(`<link\\s+rel="${rel}"\\s+href="([^"]*)"`, 'g');
  const values = [...index.matchAll(pattern)].map((match) => match[1]);
  return { value: values[0], count: values.length };
}

/** Every file the app actually ships, as staged by stage-web-root.mjs. */
function shippedSources() {
  const files = ['index.html', 'manifest.json', 'sw.js'];
  const walk = (dir) => {
    for (const entry of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name === 'vendor') continue;
        walk(rel);
      } else if (rel.endsWith('.js') || rel.endsWith('.html')) {
        files.push(rel);
      }
    }
  };
  walk('js');
  return files;
}

test('the canonical origin is a bare https origin', () => {
  assert.ok(SITE_ORIGIN.startsWith('https://'), 'the site must be served over HTTPS');
  assert.doesNotMatch(SITE_ORIGIN, /\/$/, 'SITE_ORIGIN must not carry a trailing slash');
  assert.doesNotMatch(SITE_ORIGIN, /\s/, 'SITE_ORIGIN must not contain whitespace');
});
test('the description is a real description, not a keyword list', () => {
  assert.ok(SITE_DESCRIPTION.length >= 50, 'a description under 50 chars is truncated by search engines');
  assert.ok(SITE_DESCRIPTION.length <= 160, 'a description over 160 chars is truncated by search engines');
  assert.match(SITE_DESCRIPTION, /^[A-Z].*\.$/, 'the description must read as one sentence');
});

test('index.html states the canonical and social facts exactly once', () => {
  const canonical = linkValue('canonical');
  assert.equal(canonical.count, 1, 'exactly one <link rel="canonical">');
  assert.equal(canonical.value, `${SITE_ORIGIN}/`);

  const ogUrl = metaValue('og:url');
  assert.equal(ogUrl.count, 1);
  assert.equal(ogUrl.value, canonical.value, 'og:url must agree with the canonical URL');

  const card = metaValue('twitter:card');
  assert.equal(card.count, 1);
  assert.equal(card.value, 'summary_large_image');
});

test('the social image is absolute, generated, and sized as declared', () => {
  const expected = `${SITE_ORIGIN}${SITE_IMAGE_PATH}`;
  for (const key of ['og:image', 'twitter:image']) {
    const meta = metaValue(key);
    assert.equal(meta.value, expected, `${key} must point at the generated card`);
  }
  assert.equal(metaValue('og:image:width').value, String(SITE_IMAGE_WIDTH));
  assert.equal(metaValue('og:image:height').value, String(SITE_IMAGE_HEIGHT));
  assert.ok(metaValue('og:image:alt').value.length > 0, 'og:image needs alt text');

  // Crawlers fetch the card from the custom domain root; the file it resolves to
  // is the one `npm run icons:gen` writes.
  assert.ok(existsSync(path.join(ROOT, SITE_IMAGE_PATH.replace(/^\//, ''))), `${SITE_IMAGE_PATH} is missing`);
});

test('titles and descriptions match the single owner', () => {
  assert.equal(metaValue('og:site_name').value, SITE_NAME);
  for (const key of ['og:title', 'twitter:title']) {
    assert.ok(metaValue(key).value.startsWith(SITE_NAME), `${key} must name the product`);
  }
  for (const key of ['description', 'og:description', 'twitter:description']) {
    assert.equal(metaValue(key).value, SITE_DESCRIPTION, `${key} must be the one description`);
  }
});

test('the icon set is declared and every file exists', () => {
  const icons = [...index.matchAll(/<link\s+rel="icon"\s+href="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(icons.includes('./favicon.ico'), 'the .ico answers a browser\'s own /favicon.ico request');
  assert.ok(icons.includes('./favicon.svg'), 'the scalable icon must be declared');
  assert.ok(icons.includes('./favicon-32.png'), 'a raster fallback must be declared');

  const touch = linkValue('apple-touch-icon');
  assert.equal(touch.count, 1);
  assert.equal(touch.value, './apple-touch-icon.png');

  for (const href of [...icons, touch.value]) {
    assert.ok(href.startsWith('./'), `${href} must stay relative so the build serves from any origin`);
    assert.ok(existsSync(path.join(ROOT, href.slice(2))), `${href} is declared but missing`);
  }
});

test('no shipped file uses a root-absolute asset URL', () => {
  // A leading "/" resolves against the ORIGIN, not the app. It works at a custom
  // domain root and breaks on GitHub Pages sub-paths and the Android asset
  // origin, which is exactly the defect this file exists to prevent.
  const offenders = [];
  for (const file of shippedSources()) {
    const text = read(file);
    for (const match of text.matchAll(/(?:href|src)="(\/(?!\/)[^"]*)"/g)) {
      offenders.push(`${file}: ${match[1]}`);
    }
  }
  assert.deepEqual(offenders, [], `root-absolute URLs found:\n${offenders.join('\n')}`);
});

test('no shipped file still names the previous origin', () => {
  // `js/site.js` is the ONE place allowed to name a retired origin for the
  // regression guard; even there a `github.io` string must
  // be a declared LEGACY_ORIGIN_HOSTS entry, never a stray URL.
  const declared = new Set(LEGACY_ORIGIN_HOSTS);
  const offenders = [];
  for (const file of shippedSources()) {
    const text = read(file);
    if (!text.includes('github.io')) continue;
    if (file !== 'js/site.js') { offenders.push(file); continue; }
    for (const match of text.matchAll(/[a-z0-9.-]*github\.io/g)) {
      if (!declared.has(match[0])) offenders.push(`${file}: ${match[0]}`);
    }
  }
  assert.deepEqual(offenders, [], `the retired Pages origin is still referenced in:\n${offenders.join('\n')}`);
});
