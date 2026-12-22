// =============================================================================
// INTERNAL BUILD IDENTIFIER
//
// The running build identifier is derived from the shipped runtime bytes, is
// independent of the public semantic version, and is identical for PWA and
// Android builds staged from the same source tree.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUILD_ID_PATTERN, BUILD_INFO_PATH, computeBuildId, renderBuildInfo,
} from '../scripts/build-id.mjs';
import { computeRequiredAssets } from '../scripts/gen-precache.mjs';
import { APP_BUILD_ID } from '../js/build-info.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the committed build identifier is up to date with the shipped runtime assets', () => {
  const expected = computeBuildId(computeRequiredAssets(), ROOT);
  assert.match(expected, BUILD_ID_PATTERN);
  assert.equal(APP_BUILD_ID, expected);
  assert.equal(
    readFileSync(path.join(ROOT, BUILD_INFO_PATH), 'utf8'),
    renderBuildInfo(expected),
  );
});

test('the build identifier responds to runtime asset content and ignores its own module', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'openhybrid-buildid-'));
  try {
    mkdirSync(path.join(dir, 'js'), { recursive: true });
    writeFileSync(path.join(dir, 'index.html'), 'one');
    writeFileSync(path.join(dir, 'js', 'app.js'), 'a');
    writeFileSync(path.join(dir, 'js', 'build-info.js'), renderBuildInfo('b000000000000'));
    const assets = ['./index.html', './js/app.js', './js/build-info.js'];
    const first = computeBuildId(assets, dir);
    assert.match(first, BUILD_ID_PATTERN);
    assert.equal(computeBuildId([...assets].reverse(), dir), first, 'asset order is deterministic');

    writeFileSync(path.join(dir, 'js', 'build-info.js'), renderBuildInfo('bfffffffffff'));
    assert.equal(computeBuildId(assets, dir), first, 'the generated module cannot hash itself');

    writeFileSync(path.join(dir, 'js', 'app.js'), 'b');
    assert.notEqual(computeBuildId(assets, dir), first, 'a shipped asset change changes the identifier');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
