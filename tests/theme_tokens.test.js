// =============================================================================
// THEME TOKENS
//
// The semantic layer is the only colour contract components may consume.
// These tests pin the Midnight/light values, the CSS definitions, and the
// subscribe/apply path used by canvas/SVG charts.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import {
  EMBER_TOKENS, FOREST_TOKENS, LIGHT_TOKENS, MIDNIGHT_TOKENS, PALETTE_TOKENS, SLATE_TOKENS,
  TOKEN_KEYS, applyThemeTokens, activePalette, resolveThemeTokens, useThemeTokens,
} from '../js/theme/tokens.js';
import { PALETTES } from '../js/theme.js';

const CSS = readFileSync(new URL('../css/tokens.css', import.meta.url), 'utf8');

// The surface ladder is pinned, not just the base surface: cards are separated
// by luminance alone (borderless), so a drifted step is a visual regression the
// contrast checks cannot see.
test('Studio matches the approved semantic baseline, while retaining the Midnight preference id', () => {
  assert.equal(MIDNIGHT_TOKENS.bg, '#151614');
  assert.equal(MIDNIGHT_TOKENS['surface-1'], '#20231F');
  assert.equal(MIDNIGHT_TOKENS['surface-2'], '#282C26');
  assert.equal(MIDNIGHT_TOKENS['surface-3'], '#323730');
  assert.equal(MIDNIGHT_TOKENS['text-3'], '#A0A79D');
  assert.equal(MIDNIGHT_TOKENS.text, '#F3F2ED');
  assert.equal(MIDNIGHT_TOKENS.accent, '#9FE4CF');
  assert.equal(MIDNIGHT_TOKENS['on-accent'], '#10291F');
  assert.equal(LIGHT_TOKENS.bg, '#F8F7F3');
  assert.equal(LIGHT_TOKENS.accent, '#087465');
  assert.equal(MIDNIGHT_TOKENS['domain-strength'], '#7C8CFF');
  assert.equal(MIDNIGHT_TOKENS['data-8'], '#8A8A8A');
});

test('every JS token has a CSS custom property in both themes', () => {
  for (const key of TOKEN_KEYS) {
    const prop = `--${key}:`;
    assert.ok(CSS.split(prop).length >= 3, `${prop} is not defined in both :root and light`);
  }
});

test('light and dark expose the same token vocabulary', () => {
  assert.deepEqual(Object.keys(LIGHT_TOKENS).sort(), Object.keys(MIDNIGHT_TOKENS).sort());
  for (const tokens of [SLATE_TOKENS, FOREST_TOKENS, EMBER_TOKENS]) {
    assert.deepEqual(Object.keys(tokens).sort(), Object.keys(MIDNIGHT_TOKENS).sort());
  }
});

test('every palette id has tokens and a CSS block, and light ignores palette', () => {
  assert.deepEqual(Object.keys(PALETTE_TOKENS).sort(), PALETTES.map((p) => p.id).sort());
  for (const id of Object.keys(PALETTE_TOKENS)) {
    if (id !== 'midnight') {
      assert.ok(CSS.includes(`html[data-theme="dark"][data-palette="${id}"]`), `${id} has no CSS block`);
    }
    const dom = new JSDOM(`<!doctype html><html data-theme="dark" data-palette="${id}"></html>`);
    const root = dom.window.document.documentElement;
    assert.equal(activePalette(root), id);
    assert.equal(resolveThemeTokens(root).bg, PALETTE_TOKENS[id].bg);
    root.setAttribute('data-theme', 'light');
    assert.equal(resolveThemeTokens(root)['surface-1'], '#FFFFFF');
  }
  assert.equal(PALETTE_TOKENS.midnight.bg, '#151614');
  assert.notEqual(PALETTE_TOKENS.slate.bg, PALETTE_TOKENS.forest.bg);
  assert.notEqual(PALETTE_TOKENS.forest.bg, PALETTE_TOKENS.ember.bg);
});

test('applyThemeTokens writes the layer and useThemeTokens reacts', () => {
  const dom = new JSDOM('<!doctype html><html data-theme="dark"><body></body></html>');
  globalThis.window = dom.window;
  globalThis.CustomEvent = dom.window.CustomEvent;
  const root = dom.window.document.documentElement;
  const seen = [];
  const unsubscribe = useThemeTokens((tokens, mode) => seen.push({ tokens, mode }), root);
  assert.equal(seen.at(-1).mode, 'dark');
  applyThemeTokens(root);
  assert.equal(root.style.getPropertyValue('--accent'), '#9FE4CF');

  root.setAttribute('data-theme', 'light');
  applyThemeTokens(root);
  assert.equal(root.style.getPropertyValue('--accent'), '#087465');
  assert.equal(seen.at(-1).mode, 'light');
  unsubscribe();
  applyThemeTokens(root);
  assert.equal(seen.length, 3, 'unsubscribe stops further callbacks');
  delete globalThis.window;
  delete globalThis.CustomEvent;
});

test('resolveThemeTokens follows data-theme, not the OS', () => {
  const dom = new JSDOM('<!doctype html><html data-theme="light"></html>');
  assert.equal(resolveThemeTokens(dom.window.document.documentElement)['surface-1'], '#FFFFFF');
});
