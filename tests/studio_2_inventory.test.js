// @ts-check
// Studio 2.0 — exhaustive inventory and responsive-shell guards.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DESTINATIONS } from '../js/navigation/destinations.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const inventory = JSON.parse(readFileSync(path.join(ROOT, 'docs/design/studio-2.0/inventory.json'), 'utf8'));
const index = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = readFileSync(path.join(ROOT, 'css/studio-2.css'), 'utf8');

const ALLOWED = new Set([
  'REFINED', 'REDESIGNED', 'CONSOLIDATED', 'REMOVED WITH JUSTIFICATION',
  'REVIEWED AND RETAINED', 'DEVICE-DEPENDENT / OUTSTANDING',
]);

test('Studio 2.0 inventory covers every registered destination exactly once', () => {
  const rows = inventory.destinations;
  assert.equal(rows.length, DESTINATIONS.length, 'no destination may be dropped from the register');
  const ids = new Set(rows.map((r) => r.id));
  assert.equal(ids.size, rows.length, 'no duplicate destination rows');
  for (const destination of DESTINATIONS) {
    const row = rows.find((r) => r.id === destination.id);
    assert.ok(row, `missing inventory disposition for ${destination.id}`);
    assert.equal(row.status, destination.status, `status drift for ${destination.id}`);
    assert.equal(row.kind, destination.kind, `kind drift for ${destination.id}`);
    assert.equal(row.owner, destination.owner, `owner drift for ${destination.id}`);
    assert.ok(ALLOWED.has(row.disposition), `unknown disposition for ${destination.id}`);
    assert.ok(row.rationale && row.rationale.length > 10, `rationale required for ${destination.id}`);
  }
});

test('every static data-modal-root is inventoried with a valid disposition', () => {
  const roots = new Set([...index.matchAll(/<[^>]*\bdata-modal-root\b[^>]*>/g)]
    .map((match) => match[0].match(/\bid="([^"]+)"/)?.[1])
    .filter(Boolean));
  const rows = inventory.modalRoots;
  assert.equal(rows.length, roots.size, 'modal root count must match shipped static roots');
  for (const root of roots) {
    const row = rows.find((r) => r.id === root);
    assert.ok(row, `missing modal disposition for #${root}`);
    assert.ok(ALLOWED.has(row.disposition), `unknown modal disposition for #${root}`);
  }
});

test('aliases consolidate and retired orphans carry an explicit justification', () => {
  const rows = new Map(inventory.destinations.map((row) => [row.id, row]));
  for (const row of rows.values()) {
    if (row.status === 'alias' || (row.status === 'orphan' && row.aliasOf)) {
      assert.equal(row.disposition, 'CONSOLIDATED', `${row.id} must consolidate into its canonical route`);
    }
    if (row.status === 'orphan' && !row.aliasOf) {
      assert.equal(row.disposition, 'REMOVED WITH JUSTIFICATION', `${row.id} must justify retirement`);
    }
    if (row.status === 'live') assert.notEqual(row.disposition, 'REMOVED WITH JUSTIFICATION');
  }
});

test('Studio 2.0 layer is precached after the legacy layers and defines the responsive shell', () => {
  assert.match(index, /href="\.\/css\/adaptive\.css"[\s\S]*?href="\.\/css\/studio-2\.css"/);
  assert.match(readFileSync(path.join(ROOT, 'scripts/gen-precache.mjs'), 'utf8'), /'\.\/css\/studio-2\.css'/);
  assert.match(readFileSync(path.join(ROOT, 'scripts/gen-precache.mjs'), 'utf8'), /'\.\/css\/studio3\.css'/);
  assert.match(readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), /"\.\/css\/studio-2\.css"/);
  assert.match(readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), /"\.\/css\/studio3\.css"/);
  for (const width of ['760px', '1000px', '1120px', '1440px', '1760px', '2400px']) {
    assert.ok(css.includes(`@media (min-width: ${width})`), `missing responsive breakpoint ${width}`);
  }
  assert.match(css, /html\[data-theme\] body nav\.bottom-nav/);
  assert.match(css, /\.nav-desktop-only \{ display: none; \}/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

test('desktop shell, Settings rail and master-detail surfaces are wired in one DOM', () => {
  assert.match(index, /id="studioNavToggle"/);
  assert.match(index, /id="settingsDesktopRail"/);
  assert.match(index, /id="activitiesMaster"/);
  assert.match(readFileSync(path.join(ROOT, 'js/app.js'), 'utf8'), /function initStudioShell\(/);
  assert.match(readFileSync(path.join(ROOT, 'js/app.js'), 'utf8'), /showLibraryMaster/);
  assert.match(readFileSync(path.join(ROOT, 'js/settings.js'), 'utf8'), /function _initDesktopSettingsRail\(/);
  assert.match(readFileSync(path.join(ROOT, 'js/activities.js'), 'utf8'), /function renderHistoryMaster\(/);
});

test('emoji control glyphs replaced by the shared SVG icon family', () => {
  for (const glyph of ['⏸', '📍', '⌚', '🚨']) {
    assert.ok(!index.includes(glyph), `static chrome still contains emoji control ${glyph}`);
  }
  assert.match(readFileSync(path.join(ROOT, 'js/ui/icons.js'), 'utf8'), /stop:/);
  assert.match(readFileSync(path.join(ROOT, 'js/ui/icons.js'), 'utf8'), /watch:/);
});
