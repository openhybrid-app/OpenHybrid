// =============================================================================
// SEMANTIC VERSIONING — single source, mirrors, UI display and policy guards
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION } from '../js/constants.js';
import { APP_BUILD_ID } from '../js/build-info.js';
import { renderSettingsPage } from '../js/settings/render.js';
import {
  compareVersions, parsePublicVersion, validateVersionSources,
} from '../scripts/lib/release-version.mjs';
import { readVersionSources } from '../scripts/version.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

test('public versions parse strict semver and rc candidates, rejecting prefixes/other suffixes', () => {
  assert.deepEqual(parsePublicVersion('0.9.0'),
    { version: '0.9.0', versionName: '0.9.0', major: 0, minor: 9, patch: 0, prerelease: null });
  assert.deepEqual(parsePublicVersion('1.0.0-rc.1'),
    { version: '1.0.0-rc.1', versionName: '1.0.0-rc.1', major: 1, minor: 0, patch: 0, prerelease: 'rc.1' });
  assert.equal(parsePublicVersion('10.20.30').major, 10);
  for (const invalid of [
    'v0.9.0', '0.9', '0.9.0.0', '00.9.0', '0.09.0', '0.9.00',
    '0.9.0-rc0', '0.9.0-rc.0', '0.9.0-rc.01', '0.9.0-beta.1', '0.9.0+build',
    '', null, 90,
  ]) {
    assert.equal(parsePublicVersion(invalid), null, JSON.stringify(invalid));
  }
  assert.ok(compareVersions(parsePublicVersion('0.9.0-rc.1'), parsePublicVersion('0.9.0-rc.2')) < 0);
  assert.ok(compareVersions(parsePublicVersion('0.9.0-rc.2'), parsePublicVersion('0.9.0')) < 0);
});

test('the repository version sources are synced and remain pre-1.0 from the 0.9.0 baseline', () => {
  const sources = readVersionSources();
  const result = validateVersionSources(sources);
  assert.deepEqual(result.errors, []);
  assert.equal(result.version, sources.packageVersion);
  assert.equal(sources.packageVersionCode, 1660);
  assert.equal(sources.androidUsesPackageVersionCode, true);
  assert.equal(sources.appVersion, sources.packageVersion);
  assert.equal(sources.lockVersion, sources.packageVersion);
  assert.equal(sources.lockRootVersion, sources.packageVersion);
  assert.equal(sources.androidUsesPackageJson, true);
  assert.equal(APP_VERSION, sources.packageVersion, 'runtime APP_VERSION is the checked package version');
  const baseline = parsePublicVersion(sources.packageVersion);
  assert.ok(baseline && baseline.major === 0,
    `OpenHybrid remains pre-1.0 until the approved roadmap and release gates complete; got ${sources.packageVersion}`);
  assert.ok(compareVersions(baseline, parsePublicVersion('0.9.0')) >= 0,
    `initial semantic baseline must be at least 0.9.0, got ${sources.packageVersion}`);
});

test('a drifted APP_VERSION, lockfile or Android default fails the source check', () => {
  const base = {
    packageVersion: '0.9.0', packageVersionCode: 1647, appVersion: '0.9.0', lockVersion: '0.9.0',
    lockRootVersion: '0.9.0', androidUsesPackageJson: true, androidUsesPackageVersionCode: true,
  };
  assert.deepEqual(validateVersionSources(base).errors, []);
  assert.deepEqual(validateVersionSources({
    ...base, packageVersion: '1.0.0-rc.1', packageVersionCode: 1648, appVersion: '1.0.0-rc.1',
    lockVersion: '1.0.0-rc.1', lockRootVersion: '1.0.0-rc.1',
  }).errors, []);
  assert.match(validateVersionSources({ ...base, packageVersionCode: 1646 }).errors.join('\n'), /must exceed the migration baseline floor 1646/);
  assert.match(validateVersionSources({ ...base, packageVersionCode: 1.5 }).errors.join('\n'), /positive integer/);
  assert.match(validateVersionSources({ ...base, androidUsesPackageVersionCode: false }).errors.join('\n'), /default versionCode must read package.json androidVersionCode/);
  assert.match(validateVersionSources({ ...base, packageVersion: 'v0.9.0' }).errors.join('\n'), /strict MAJOR\.MINOR\.PATCH/);
  assert.match(validateVersionSources({ ...base, packageVersion: '0.9.0-beta.1' }).errors.join('\n'), /strict MAJOR\.MINOR\.PATCH/);
  assert.match(validateVersionSources({ ...base, appVersion: '0.8.0' }).errors.join('\n'), /js\/constants\.js APP_VERSION/);
  assert.match(validateVersionSources({ ...base, lockVersion: '0.8.0' }).errors.join('\n'), /package-lock\.json version/);
  assert.match(validateVersionSources({ ...base, lockRootVersion: '0.8.0' }).errors.join('\n'), /packages\[""\]\.version/);
  assert.match(validateVersionSources({ ...base, androidUsesPackageJson: false }).errors.join('\n'), /android\/app\/build\.gradle\.kts/);
});

test('the Android Gradle defaults read package.json versionName and explicit versionCode', () => {
  const gradle = read('android/app/build.gradle.kts');
  assert.match(gradle, /rootProject\.file\("\.\.\/package\.json"\)\s*\.readText\(\)/);
  assert.match(gradle, /versionName\s*=\s*System\.getenv\("VERSION_NAME"\)\s*\?:\s*packageVersion/);
  assert.match(gradle, /versionCode\s*=\s*System\.getenv\("VERSION_CODE"\)\?\.toIntOrNull\(\)\s*\?:\s*packageVersionCode/);
  assert.ok(gradle.includes('androidVersionCode'));
  assert.doesNotMatch(gradle, /versionName\s*=\s*System\.getenv\("VERSION_NAME"\)\s*\?:\s*"1\.0\.0"/);
  assert.ok(gradle.includes('-rc'), 'Android default accepts rc semver from package.json');
});

test('the version check CLI passes on the repository', () => {
  const result = spawnSync(process.execPath, ['scripts/version.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /version check passed: openHybrid \d+\.\d+\.\d+/);
});

test('About shows the running version and internal build identifier, and the category route links to it', () => {
  const state = { settings: {}, healthConnect: {}, prGoals: {} };
  const store = { summary: () => '' };
  const about = { innerHTML: '', querySelector: () => null };
  renderSettingsPage(about, 'about', state, store);
  assert.match(about.innerHTML, /class="s-data-panel s-version-panel"/);
  assert.match(about.innerHTML, /id="settingsInstalledVersionTitle"[^>]*>openHybrid v[0-9]+\.[0-9]+\.[0-9]+(-rc\.[1-9][0-9]*)?</);
  assert.match(about.innerHTML, new RegExp(`openHybrid v${APP_VERSION.replace(/\./g, '\\.')}`));
  assert.match(about.innerHTML, new RegExp(`id="settingsInstalledBuildId">${APP_BUILD_ID}<`));
  assert.match(APP_BUILD_ID, /^b[0-9a-f]{12}$/);
  assert.match(about.innerHTML, /This public version and internal build identify the app running here/);
  assert.match(about.innerHTML, /Installed version/);
  assert.match(about.innerHTML, /Internal build/);
  assert.match(about.innerHTML, /The version running on this device/);

  const support = { innerHTML: '', querySelector: () => null };
  renderSettingsPage(support, 'app-support', state, store);
  assert.match(support.innerHTML, /data-action="open-settings-page" data-context="about"/);
  assert.match(support.innerHTML, new RegExp(`openHybrid v${APP_VERSION.replace(/\./g, '\\.')}`));
  assert.doesNotMatch(support.innerHTML, /class="s-data-panel s-version-panel"/);
});
