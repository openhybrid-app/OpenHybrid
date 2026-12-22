// =============================================================================
// PRODUCTION RELEASE VERSIONING
//
// The owner tags a production milestone `v<package.json version>` on main,
// using strict pre-1.0/stable semver or an `-rc.N` release candidate. versionName
// is the semantic tag; versionCode is the explicit package.json
// androidVersionCode (independent of git commit count) and must strictly
// exceed the migration floor and every previous GitHub Release. Tags move
// forward on main, so an older branch cannot be released as a newer version.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  LAST_SHIPPED_VERSION_CODE, RELEASE_APPLICATION_ID, RELEASE_CERTIFICATE_SHA256,
  compareVersions, parsePublicVersion, parseReleaseTag, validateBuildOnlyVersion, validateRelease,
} from '../scripts/lib/release-version.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('pre-1.0, stable and rc milestone tags parse to a semantic versionName', () => {
  assert.deepEqual(parseReleaseTag('v0.9.0'),
    { tag: 'v0.9.0', versionName: '0.9.0', major: 0, minor: 9, patch: 0, prerelease: null });
  assert.deepEqual(parseReleaseTag('v1.0.0-rc.1'),
    { tag: 'v1.0.0-rc.1', versionName: '1.0.0-rc.1', major: 1, minor: 0, patch: 0, prerelease: 'rc.1' });
  assert.deepEqual(parseReleaseTag('v12.34.567'),
    { tag: 'v12.34.567', versionName: '12.34.567', major: 12, minor: 34, patch: 567, prerelease: null });
  assert.equal(parsePublicVersion('0.9.0-rc.1').versionName, '0.9.0-rc.1');
});

test('non-semver, malformed or unsupported tags are refused', () => {
  for (const tag of [
    '0.9.0', 'v0.9', 'v0.9.0.1', 'v00.9.0', 'v0.09.0', 'v0.9.00',
    'v0.9.0-rc', 'v0.9.0-rc.0', 'v0.9.0-rc.01', 'v0.9.0-rc1', 'v0.9.0-beta.1',
    'v0.9.0+build', 'v0.9.x', 'v', 'V0.9.0', ' v0.9.0', '',
  ]) {
    assert.equal(parseReleaseTag(tag), null, tag);
  }
});

test('versions compare by core, then rc order, with stable above its candidates', () => {
  assert.ok(compareVersions(parseReleaseTag('v0.9.0'), parseReleaseTag('v0.8.9')) > 0);
  assert.ok(compareVersions(parseReleaseTag('v0.10.0'), parseReleaseTag('v0.9.99')) > 0);
  assert.ok(compareVersions(parseReleaseTag('v1.0.0'), parseReleaseTag('v0.99.99')) > 0);
  assert.equal(compareVersions(parseReleaseTag('v0.9.0'), parseReleaseTag('v0.9.0')), 0);
  assert.ok(compareVersions(parseReleaseTag('v0.9.0-rc.1'), parseReleaseTag('v0.9.0-rc.2')) < 0);
  assert.ok(compareVersions(parseReleaseTag('v0.9.0-rc.2'), parseReleaseTag('v0.9.0')) < 0);
  assert.ok(compareVersions(parseReleaseTag('v0.9.0'), parseReleaseTag('v0.9.1')) < 0);
  assert.ok(compareVersions(parseReleaseTag('v1.0.0-rc.1'), parseReleaseTag('v1.0.0')) < 0);
});

test('the migration floor matches the distribution ledger and package versionCode is explicit 1651', () => {
  const ledger = readFileSync(path.join(ROOT, 'docs/RELEASES.md'), 'utf8');
  const floor = Number(/Migration baseline floor[^\n]*:\s*\*\*(\d+)\*\*/.exec(ledger)?.[1]);
  assert.equal(Number.isInteger(floor), true, 'the ledger must state the migration baseline floor');
  assert.equal(LAST_SHIPPED_VERSION_CODE, floor,
    'release-version floor must not reset or lag behind the distributed-build ledger');
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.androidVersionCode, LAST_SHIPPED_VERSION_CODE + 5,
    'the 0.35.0 Settings 4.0 acceptance candidate must use explicit versionCode 1651');
  assert.equal(pkg.version, '0.35.0');
});

test('the first pre-1.0 milestone must exceed the last automatic signed build', () => {
  const below = validateRelease({ tag: 'v0.9.0', versionCode: LAST_SHIPPED_VERSION_CODE, floor: LAST_SHIPPED_VERSION_CODE });
  assert.match(below.errors.join('\n'), new RegExp(`must exceed the last shipped build ${LAST_SHIPPED_VERSION_CODE}`));

  const above = validateRelease({ tag: 'v0.9.0', versionCode: LAST_SHIPPED_VERSION_CODE + 1, floor: LAST_SHIPPED_VERSION_CODE });
  assert.deepEqual(above.errors, []);
  assert.equal(above.versionName, '0.9.0');
  assert.equal(above.versionCode, LAST_SHIPPED_VERSION_CODE + 1);
  assert.equal(above.prerelease, true, 'pre-1.0.0 milestones are GitHub pre-releases');
});

test('a production tag must equal the public semantic version source', () => {
  const matching = validateRelease({
    tag: 'v0.9.0', versionCode: LAST_SHIPPED_VERSION_CODE + 1, publicVersion: '0.9.0',
  });
  assert.deepEqual(matching.errors, []);
  assert.equal(matching.versionName, '0.9.0');
  assert.equal(matching.prerelease, true, '0.x milestones remain GitHub pre-releases');

  const matchingRc = validateRelease({
    tag: 'v1.0.0-rc.1', versionCode: LAST_SHIPPED_VERSION_CODE + 1, publicVersion: '1.0.0-rc.1',
  });
  assert.deepEqual(matchingRc.errors, []);
  assert.equal(matchingRc.versionName, '1.0.0-rc.1');
  assert.equal(matchingRc.prerelease, true, 'release candidates are GitHub pre-releases');

  const stable = validateRelease({
    tag: 'v1.0.0', versionCode: LAST_SHIPPED_VERSION_CODE + 1, publicVersion: '1.0.0',
  });
  assert.deepEqual(stable.errors, []);
  assert.equal(stable.prerelease, false, 'v1.0.0 is the first stable full GitHub release');

  const mismatch = validateRelease({
    tag: 'v0.10.0', versionCode: LAST_SHIPPED_VERSION_CODE + 1, publicVersion: '0.9.0',
  });
  assert.match(mismatch.errors.join('\n'), /must equal the public application version v0\.9\.0/);
  const rcMismatch = validateRelease({
    tag: 'v0.9.0-rc.1', versionCode: LAST_SHIPPED_VERSION_CODE + 1, publicVersion: '0.9.0',
  });
  assert.match(rcMismatch.errors.join('\n'), /must equal the public application version v0\.9\.0/);
  const badSource = validateRelease({
    tag: 'v0.9.0', versionCode: LAST_SHIPPED_VERSION_CODE + 1, publicVersion: 'v0.9.0',
  });
  assert.match(badSource.errors.join('\n'), /strict MAJOR\.MINOR\.PATCH/);
});

test('a milestone must be newer than the previous release in both senses', () => {
  const previous = { tag: 'v0.8.0', versionCode: 1700 };
  assert.deepEqual(validateRelease({ tag: 'v0.9.0', versionCode: 1701, previous }),
    { errors: [], versionName: '0.9.0', versionCode: 1701, prerelease: true });

  const rcFlow = [
    ['v0.9.0-rc.1', { tag: 'v0.8.0', versionCode: 1700 }],
    ['v0.9.0-rc.2', { tag: 'v0.9.0-rc.1', versionCode: 1701 }],
    ['v0.9.0', { tag: 'v0.9.0-rc.2', versionCode: 1702 }],
    ['v1.0.0-rc.1', { tag: 'v0.9.0', versionCode: 1703 }],
    ['v1.0.0', { tag: 'v1.0.0-rc.1', versionCode: 1704 }],
  ];
  let count = 1701;
  for (const [tag, prev] of rcFlow) {
    const result = validateRelease({ tag, versionCode: count, previous: prev });
    assert.deepEqual(result.errors, [], `${tag} after ${prev.tag}`);
    count += 1;
  }

  const stable = validateRelease({ tag: 'v1.0.0', versionCode: 2000, previous: { tag: 'v0.9.0', versionCode: 1900 } });
  assert.deepEqual(stable.errors, []);
  assert.equal(stable.prerelease, false, 'v1.0.0 and later are full releases');

  const olderTag = validateRelease({ tag: 'v0.7.9', versionCode: 1701, previous });
  assert.match(olderTag.errors.join('\n'), /must be a later semantic version than v0\.8\.0/);

  const sameTag = validateRelease({ tag: 'v0.8.0', versionCode: 1701, previous });
  assert.match(sameTag.errors.join('\n'), /must be a later semantic version/);

  const rcAfterStable = validateRelease({ tag: 'v1.0.0-rc.1', versionCode: 1800, previous: { tag: 'v1.0.0', versionCode: 1799 } });
  assert.match(rcAfterStable.errors.join('\n'), /must be a later semantic version/);

  const nonIncreasing = validateRelease({ tag: 'v0.9.0', versionCode: 1700, previous });
  assert.match(nonIncreasing.errors.join('\n'), /must exceed the previous release 1700/);
});

test('an invalid previous release tag or count fails closed', () => {
  const badTag = validateRelease({ tag: 'v0.9.0', versionCode: 1800, previous: { tag: 'release-0.8', versionCode: 1700 } });
  assert.match(badTag.errors.join('\n'), /previous release tag release-0\.8 is not a vMAJOR\.MINOR\.PATCH/);

  const badCount = validateRelease({ tag: 'v0.9.0', versionCode: 1800, previous: { tag: 'v0.8.0', versionCode: 0 } });
  assert.match(badCount.errors.join('\n'), /has no valid versionCode/);
});

test('build-only main uses a non-release versionName and still enforces the floor', () => {
  const atFloor = validateBuildOnlyVersion({ versionCode: LAST_SHIPPED_VERSION_CODE, floor: LAST_SHIPPED_VERSION_CODE });
  assert.match(atFloor.errors.join('\n'), /must exceed the last shipped build/);

  const above = validateBuildOnlyVersion({ versionCode: LAST_SHIPPED_VERSION_CODE + 1, floor: LAST_SHIPPED_VERSION_CODE });
  assert.deepEqual(above.errors, []);
  assert.equal(above.versionName, `0.0.0-main.${LAST_SHIPPED_VERSION_CODE + 1}`);
  assert.equal(above.prerelease, false, 'a build-only main artifact is not a GitHub release');

  const previous = { tag: 'v0.9.0', versionCode: 1700 };
  assert.match(validateBuildOnlyVersion({ versionCode: 1700, previous }).errors.join('\n'), /must exceed the previous release 1700/);
  assert.deepEqual(validateBuildOnlyVersion({ versionCode: 1701, previous }).errors, []);
});

test('the fixed release identity matches the Android project', () => {
  const gradle = readFileSync(path.join(ROOT, 'android/app/build.gradle.kts'), 'utf8');
  assert.match(gradle, new RegExp(`applicationId = "${RELEASE_APPLICATION_ID}"`));
  assert.match(RELEASE_CERTIFICATE_SHA256, /^[0-9a-f]{64}$/);
});

test('the CLI refuses an invalid tag before resolving any previous release', () => {
  const invalid = spawnSync(process.execPath, ['scripts/release-version.mjs', '0.9.0'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /must match vMAJOR\.MINOR\.PATCH or vMAJOR\.MINOR\.PATCH-rc\.N/);
});

test('the CLI refuses a tag that differs from package.json before any API call', () => {
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const next = parsePublicVersion(pkg.version);
  const other = `v${next.major}.${next.minor + 1}.${next.patch}`;
  const mismatch = spawnSync(process.execPath, ['scripts/release-version.mjs', other], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(mismatch.status, 1);
  assert.match(mismatch.stderr, new RegExp(`must equal the public application version v${pkg.version.replace(/\./g, '\\.')}`));
});

function versionFixtures() {
  const dir = mkdtempSync(path.join(tmpdir(), 'openhybrid-version-fixture-'));
  mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  cpSync(path.join(ROOT, 'scripts/release-version.mjs'), path.join(dir, 'scripts/release-version.mjs'));
  cpSync(path.join(ROOT, 'scripts/lib'), path.join(dir, 'scripts/lib'), { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('config', 'user.name', 'OpenHybrid');
  git('config', 'user.email', 'noreply@openhybrid.app');
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'openhybrid', version: '0.32.0', androidVersionCode: 1646 }, null, 2) + '\n');
  git('add', '-A');
  git('commit', '-qm', 'previous');
  git('tag', '-a', 'v0.32.0', '-m', 'previous');
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'openhybrid', version: '0.33.0', androidVersionCode: 1647 }, null, 2) + '\n');
  git('add', '-A');
  git('commit', '-qm', 'current');
  return { dir, git };
}

test('tagged release validates explicit versionCode 1647 and reads the previous tag package value', () => {
  const { dir, git } = versionFixtures();
  try {
    git('tag', '-a', 'v0.33.0', '-m', 'OpenHybrid 0.33.0');
    const result = spawnSync(process.execPath, ['scripts/release-version.mjs', 'v0.33.0', '--previous-tag', 'v0.32.0'], {
      cwd: dir, encoding: 'utf8', env: { ...process.env, GITHUB_SHA: '', GITHUB_REF: '' },
    });
    assert.equal(result.status, 0, result.stderr);
    const out = JSON.parse(result.stdout.trim().split('\n').pop());
    assert.equal(out.versionName, '0.33.0');
    assert.equal(out.versionCode, 1647);
    assert.equal(out.previousTag, 'v0.32.0');
    assert.equal(out.previousVersionCode, 1646);
    assert.equal(out.prerelease, true);
    assert.equal(git('status', '--porcelain'), '', 'version validation leaves the clean checkout untouched');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('shallow clone keeps explicit versionCode 1647 instead of commit count 1', () => {
  const { dir } = versionFixtures();
  const shallow = mkdtempSync(path.join(tmpdir(), 'openhybrid-shallow-'));
  try {
    execFileSync('git', ['clone', '--depth', '1', `file://${dir}`, shallow], { encoding: 'utf8' });
    const count = Number(execFileSync('git', ['rev-list', '--count', 'HEAD'], { cwd: shallow, encoding: 'utf8' }).trim());
    assert.equal(count, 1, 'fixture must be a one-commit shallow clone');
    const shimDir = mkdtempSync(path.join(tmpdir(), 'openhybrid-gh-shim-'));
    writeFileSync(path.join(shimDir, 'gh'), '#!/bin/sh\necho "[]"\n', { mode: 0o755 });
    const result = spawnSync(process.execPath, ['scripts/release-version.mjs', '--main-build', '--previous-code', '1646'], {
      cwd: shallow, encoding: 'utf8', env: { ...process.env, PATH: `${shimDir}:${process.env.PATH}`, GITHUB_SHA: '', GITHUB_REF: '' },
    });
    rmSync(shimDir, { recursive: true, force: true });
    assert.equal(result.status, 0, result.stderr);
    const out = JSON.parse(result.stdout.trim().split('\n').pop());
    assert.equal(out.versionCode, 1647);
    assert.equal(out.versionName, '0.0.0-main.1647');
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(shallow, { recursive: true, force: true });
  }
});
