// =============================================================================
// OpenHybrid 0.42 Phase B.1 — R8 visual gallery index/manifest guard
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-b');
const PREVIEWS = path.join(BASE, 'previews');
const manifest = JSON.parse(readFileSync(path.join(PREVIEWS, 'manifest.json'), 'utf8'));
const index = readFileSync(path.join(PREVIEWS, 'index.html'), 'utf8');

test('B1 R8 gallery manifest is ranked/indexed and covers all 37 evidence areas plus sheets/accents', () => {
  assert.equal(manifest.syntheticDataOnly, true);
  assert.match(manifest.referenceStatus, /R0 archive missing \/ live URL HTTP 401/i);
  assert.match(manifest.referenceStatus, /no parity claim/i);
  assert.equal(manifest.captures.length, 62, '62 indexed entries (53 production screenshots + 9 sheets)');
  const sheets = manifest.captures.filter((entry) => entry.sheet === true);
  assert.equal(sheets.length, 9, '9 comparison/contact sheets indexed');
  const screenshots = manifest.captures.filter((entry) => entry.sheet !== true);
  assert.equal(screenshots.length, 53, '53 production screenshots indexed');
  assert.equal(manifest.accents.length, 12, '12 accent renders');
  assert.equal(new Set(manifest.captures.map((entry) => entry.name)).size, 62, 'capture names unique');
  assert.equal(new Set(manifest.accents.map((entry) => entry.id)).size, 12, 'accent ids unique');
  const groups = [...new Set(manifest.captures.map((entry) => entry.group))];
  assert.equal(groups.length, 38, '38 gallery groups');
  const numbered = new Set();
  for (const capture of manifest.captures) {
    assert.ok(capture.file && existsSync(path.join(BASE, capture.file)), `missing capture ${capture.file}`);
    assert.ok(capture.description && capture.description.length > 10, `${capture.name} description`);
    assert.equal(capture.syntheticDataOnly, true);
    for (const requirement of capture.requirements || []) {
      const match = /^(\d+)\s/.exec(requirement);
      if (match) numbered.add(Number(match[1]));
    }
  }
  for (let area = 1; area <= 37; area += 1) assert.ok(numbered.has(area), `missing evidence area ${area}`);
  for (const accent of manifest.accents) {
    assert.ok(accent.file && existsSync(path.join(PREVIEWS, accent.file)), `missing accent ${accent.file}`);
    assert.ok(accent.name && accent.hex);
  }
});

test('B1 R8 gallery index links every manifest capture without external/remote media', () => {
  assert.match(index, /Synthetic data only/i);
  assert.match(index, /R0 external reference archive remains missing\/HTTP 401/i);
  assert.doesNotMatch(index, /https?:\/\//, 'gallery uses local assets only');
  for (const entry of manifest.captures) assert.ok(index.includes(entry.file), `index missing ${entry.file}`);
  for (const entry of manifest.captures) assert.ok(index.includes(entry.name), `index missing name ${entry.name}`);
  for (const accent of manifest.accents) assert.ok(existsSync(path.join(PREVIEWS, accent.file)));
  // Key comparison/contact sheets from the approved review matrix.
  for (const sheet of ['today-a31-vs-production-390.png', 'strength-a31-vs-production-390.png', 'today-mobile-tablet-desktop-sheet.png', 'analytics-mobile-tablet-desktop-sheet.png', 'analytics-nine-areas-mobile-contact-sheet.png', 'accents-contact-sheet.png', 'themes-light-dark-amoled-sheet.png']) {
    assert.ok(existsSync(path.join(PREVIEWS, 'sheets', sheet)), `missing sheet ${sheet}`);
  }
});
