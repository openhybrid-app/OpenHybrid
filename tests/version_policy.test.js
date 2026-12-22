// =============================================================================
// PRODUCTION VERSION PROGRESSION POLICY
//
// Production web/Android changes require a public semantic version bump over
// the base commit; docs/tests/tooling changes do not. Pre-1.0 and release
// candidate ordering is fail-closed.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isProductionChangePath, productionChangePaths, validateVersionProgression,
} from '../scripts/lib/version-policy.mjs';

test('production paths are the shipped web root and Android application sources', () => {
  for (const file of [
    'index.html', 'manifest.json', 'sw.js', 'NOTICE.md', 'LICENSES/Apache-2.0.txt',
    'js/app.js', 'js/settings/render.js', 'css/settings.css', 'assets/brand/og-image.png',
    'android/app/build.gradle.kts', 'android/app/src/main/AndroidManifest.xml',
    'android/app/src/main/java/app/openhybrid/android/MainActivity.kt',
  ]) {
    assert.equal(isProductionChangePath(file), true, file);
  }
  for (const file of [
    'docs/versioning.md', 'AGENTS.md', 'README.md', 'scripts/version.mjs', 'tests/versioning.test.js',
    '.github/workflows/verify.yml', 'android/app/src/test/java/ExampleTest.kt',
    'android/app/src/main/assets/www/index.html',
  ]) {
    assert.equal(isProductionChangePath(file), false, file);
  }
  assert.deepEqual(productionChangePaths(['js/app.js', 'docs/versioning.md', 'scripts/build-id.mjs']), ['js/app.js']);
});

test('production changes require a strictly newer public version', () => {
  const changed = ['js/app.js', 'package.json', 'js/constants.js'];
  const missing = validateVersionProgression({ baseVersion: '0.9.0', headVersion: '0.9.0', baseVersionCode: 1647, headVersionCode: 1647, changedFiles: changed });
  assert.match(missing.errors.join('\n'), /without a public version bump/);
  assert.match(missing.errors.join('\n'), /Increase PATCH.*MINOR/);

  const patch = validateVersionProgression({ baseVersion: '0.9.0', headVersion: '0.9.1', baseVersionCode: 1647, headVersionCode: 1648, changedFiles: changed });
  assert.deepEqual(patch.errors, []);
  assert.equal(patch.bumped, true);

  const minor = validateVersionProgression({ baseVersion: '0.9.0', headVersion: '0.10.0', baseVersionCode: 1647, headVersionCode: 1648, changedFiles: changed });
  assert.deepEqual(minor.errors, []);
});

test('non-production changes do not need a public version bump', () => {
  for (const changedFiles of [
    ['docs/versioning.md', 'README.md'],
    ['tests/versioning.test.js', 'scripts/version.mjs'],
    ['.github/workflows/verify.yml'],
  ]) {
    const result = validateVersionProgression({ baseVersion: '0.9.0', headVersion: '0.9.0', baseVersionCode: 1647, headVersionCode: 1647, changedFiles });
    assert.deepEqual(result.errors, [], changedFiles.join(','));
    assert.equal(result.bumped, false);
  }
});

test('release candidates order correctly and never move a version backwards', () => {
  const changed = ['js/app.js'];
  const checks = [
    ['0.9.0-rc.1', '0.9.0-rc.2', true],
    ['0.9.0-rc.2', '0.9.0', true],
    ['0.9.0', '0.9.1', true],
    ['0.9.0', '0.10.0', true],
    ['0.9.0', '1.0.0-rc.1', true],
    ['0.9.0', '0.9.0-rc.1', false],
    ['0.9.0', '0.8.9', false],
    ['0.9.0-rc.1', '0.9.0-rc.1', false],
  ];
  for (const [baseVersion, headVersion, ok] of checks) {
    const result = validateVersionProgression({ baseVersion, headVersion, baseVersionCode: 1647, headVersionCode: 1648, changedFiles: changed });
    if (ok) assert.deepEqual(result.errors, [], `${baseVersion} -> ${headVersion}`);
    else assert.notDeepEqual(result.errors, [], `${baseVersion} -> ${headVersion}`);
  }
});

test('the one-time legacy placeholder transition to the initial 0.9.0 baseline is explicit', () => {
  const changed = ['js/app.js', 'package.json'];
  assert.notDeepEqual(
    validateVersionProgression({ baseVersion: '1.0.0', headVersion: '0.9.0', baseVersionCode: 1647, headVersionCode: 1648, changedFiles: changed }).errors,
    [],
    'the legacy transition must be explicitly allowed',
  );
  const allowed = validateVersionProgression({
    baseVersion: '1.0.0', headVersion: '0.9.0', baseVersionCode: 1647, headVersionCode: 1648, changedFiles: changed, allowLegacyTransition: true,
  });
  assert.deepEqual(allowed.errors, []);
  assert.equal(allowed.initialBaselineTransition, true);
  assert.match(
    validateVersionProgression({
      baseVersion: '1.0.0', headVersion: '0.8.0', baseVersionCode: 1647, headVersionCode: 1648, changedFiles: changed, allowLegacyTransition: true,
    }).errors.join('\n'),
    /moved backwards/,
  );
  assert.match(
    validateVersionProgression({ baseVersion: 'v0.9.0', headVersion: '0.9.1', baseVersionCode: 1647, headVersionCode: 1648, changedFiles: changed }).errors.join('\n'),
    /base package\.json version/,
  );
});

test('production changes require an explicit increasing androidVersionCode and reject reuse/regression', () => {
  const changed = ['js/app.js'];
  const sameCode = validateVersionProgression({
    baseVersion: '0.33.0', headVersion: '0.33.1', baseVersionCode: 1647, headVersionCode: 1647, changedFiles: changed,
  });
  assert.match(sameCode.errors.join('\n'), /without increasing package\.json androidVersionCode above 1647/);
  assert.equal(sameCode.codeBumped, false);

  const reuseAfterVersionJump = validateVersionProgression({
    baseVersion: '0.33.0', headVersion: '0.34.0', baseVersionCode: 1647, headVersionCode: 1646, changedFiles: changed,
  });
  assert.match(reuseAfterVersionJump.errors.join('\n'), /moved backwards from 1647 to 1646/);

  const increased = validateVersionProgression({
    baseVersion: '0.33.0', headVersion: '0.33.1', baseVersionCode: 1647, headVersionCode: 1648, changedFiles: changed,
  });
  assert.deepEqual(increased.errors, []);
  assert.equal(increased.codeBumped, true);

  const docsOnly = validateVersionProgression({
    baseVersion: '0.33.0', headVersion: '0.33.0', baseVersionCode: 1647, headVersionCode: 1647, changedFiles: ['docs/versioning.md'],
  });
  assert.deepEqual(docsOnly.errors, []);
  assert.equal(docsOnly.codeBumped, false);

  const nonInteger = validateVersionProgression({
    baseVersion: '0.33.0', headVersion: '0.33.1', baseVersionCode: 1647, headVersionCode: 'next', changedFiles: changed,
  });
  assert.match(nonInteger.errors.join('\n'), /head package\.json androidVersionCode/);
});
