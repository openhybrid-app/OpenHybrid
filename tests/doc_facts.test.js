// =============================================================================
// DOC FACTS — one generator per number the primary docs state
//
// The drift audit (docs/audit/doc-drift-2026-11-30.md) found the same two
// counters wrong in five places, with no generator behind any of them. This
// ratchet derives each number from the artefact that owns it and fails when a
// doc disagrees, so a new browser check or tap intent cannot silently leave the
// brief describing an older app.
//
// It deliberately does NOT assert the node-test count: that number only exists
// after a full run, and a doc that states it will drift between releases. The
// roadmap points at `npm test` instead.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ACTION_INTENTS, DESTINATIONS } from '../js/navigation/destinations.js';
import { CORE_EXERCISES, EXERCISES } from '../js/exercises/catalog.js';
import { PROGRAM_CATALOG } from '../js/programs/catalog.js';
import { BROWSER_CHECK_INVENTORY } from '../scripts/lib/browser-check-inventory.mjs';
import { MIDNIGHT_TOKENS, LIGHT_TOKENS, PALETTE_TOKENS } from '../js/theme/tokens.js';
import { CURRENT_SCHEMA_VERSION } from '../js/state/migrations.js';
import { SETTINGS_PAGES } from '../js/settings/registry.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');
// CLAUDE.md is intentionally a mandatory-read shim, not a copy of the facts.
const briefs = ['AGENTS.md'];

/** The inventory is the owner; the runner spawns exactly these files. */
function browserChecks() {
  return BROWSER_CHECK_INVENTORY.map((entry) => entry.script);
}

const checks = browserChecks();
const intents = Object.keys(ACTION_INTENTS).length;
const reviewed = EXERCISES.filter((entry) => Array.isArray(entry.instructions) && entry.instructions.length > 0).length;

test('the browser-check count in the briefs matches the runner', () => {
  assert.ok(checks.length > 0);
  for (const file of briefs) {
    const match = /(\d+) real-Chromium product checks/.exec(read(file));
    assert.ok(match, `${file} must state the browser-check count`);
    assert.equal(Number(match[1]), checks.length, `${file} states ${match[1]} checks; the runner has ${checks.length}`);
  }
  const readme = read('README.md');
  for (const match of readme.matchAll(/(\d+) Playwright (?:browser |product )?checks/g)) {
    assert.equal(Number(match[1]), checks.length, `README states ${match[1]} checks; the runner has ${checks.length}`);
  }
});

test('the tap-intent count in the briefs matches the destination registry', () => {
  for (const file of briefs) {
    const match = /there are (\d+) today/.exec(read(file));
    assert.ok(match, `${file} must state the tap-intent count`);
    assert.equal(Number(match[1]), intents, `${file} states ${match[1]} intents; the registry has ${intents}`);
  }
  // The roadmap's §24.1 figure is a dated measurement and carries its own as-of
  // line, so it is checked only for the form that says "today".
  assert.ok(DESTINATIONS.length > 0);
});

test('the delivered-foundations table counts what the code holds', () => {
  const roadmap = read('docs/IMPROVEMENT_ROADMAP.md');
  const programRow = /\| Plans \| (\d+)-program catalogue/.exec(roadmap);
  assert.ok(programRow, 'the roadmap must state the program count');
  assert.equal(Number(programRow[1]), PROGRAM_CATALOG.length);

  const exerciseRow = /\| Exercises \| (\d+) canonical exercises plus ~([\d,]+) catalogue entries, (\d+) reviewed instruction sets/.exec(roadmap);
  assert.ok(exerciseRow, 'the roadmap must state the exercise counts');
  assert.equal(Number(exerciseRow[1]), CORE_EXERCISES.length);
  assert.equal(Number(exerciseRow[2].replace(/,/g, '')), EXERCISES.length - CORE_EXERCISES.length);
  assert.equal(Number(exerciseRow[3]), reviewed);
});

test('the briefs state the reviewed core and the catalogue total the code holds', () => {
  for (const file of briefs) {
    const text = read(file);
    const imported = (EXERCISES.length - CORE_EXERCISES.length).toLocaleString('en-US');
    const total = EXERCISES.length.toLocaleString('en-US');
    assert.ok(text.includes(`${CORE_EXERCISES.length} core + ${imported} = ${total}`),
      `${file} must state "${CORE_EXERCISES.length} core + ${imported} = ${total}"`);
    assert.ok(reviewed >= CORE_EXERCISES.length, 'every core lift is reviewed and promoted entries add guidance');
  }
});

test('every browser-check path exists', () => {
  const missing = checks.filter((rel) => !existsSync(path.join(ROOT, rel)));
  assert.deepEqual(missing, [], `runner lists checks that do not exist:\n${missing.join('\n')}`);
});

test('the docs do not restate the node-test count', () => {
  // It has no generator inside the suite (it IS the suite), so it drifts on the
  // next feature. The roadmap points at `npm test` instead.
  const roadmap = read('docs/IMPROVEMENT_ROADMAP.md');
  assert.equal(/\d[\d,]* node tests/.test(roadmap), false, 'state the suite, not a number that drifts');
});

test('the design-system reference quotes the resolved Studio and Light tokens', () => {
  const design = read('DESIGN_SYSTEM.md');
  const normalize = (value) => value.toLowerCase().replace(/\s/g, '');
  for (const key of [
    'bg', 'surface-1', 'surface-2', 'surface-3', 'divider', 'border-strong',
    'text', 'text-2', 'text-3', 'text-inverse', 'accent', 'accent-pressed',
    'accent-text', 'accent-subtle', 'on-accent', 'action-fill', 'action-ink',
    'focus-ring', 'overlay-scrim',
  ]) {
    const row = design.split('\n').find(line => line.startsWith(`| \`--${key}\` |`));
    assert.ok(row, `design guide is missing --${key}`);
    const [, , dark, light] = row.split('|').map(cell => cell.trim().replace(/`/g, ''));
    assert.equal(normalize(dark), normalize(MIDNIGHT_TOKENS[key]), `Studio ${key} drifted`);
    assert.equal(normalize(light), normalize(LIGHT_TOKENS[key]), `Light ${key} drifted`);
  }
  for (const [id, palette] of Object.entries(PALETTE_TOKENS)) {
    if (id === 'midnight') continue; // Studio is the first table.
    const row = design.split('\n').find(line => line.startsWith(`| \`${id}\` |`));
    assert.ok(row, `design guide is missing ${id}`);
    const [, , bg, surface, text, accent, ink] = row.split('|').map(cell => cell.trim().replace(/`/g, ''));
    assert.deepEqual([bg, surface, text, accent, ink].map(normalize),
      ['bg', 'surface-1', 'text', 'accent', 'action-ink'].map(key => normalize(palette[key])), id);
  }
});

test('architecture and product snapshots use the actual schema and Settings page count', () => {
  const schema = /CURRENT_SCHEMA_VERSION`\s*\n?is `MIGRATIONS\.length`, currently (\d+)/.exec(read('ARCHITECTURE.md'));
  assert.ok(schema, 'architecture must identify the schema owner and current version');
  assert.equal(Number(schema[1]), CURRENT_SCHEMA_VERSION);
  const pages = /(\d+)-page information architecture/.exec(read('PRODUCT.md'));
  assert.ok(pages);
  assert.equal(Number(pages[1]), SETTINGS_PAGES.length);
});
