// @ts-check
// =============================================================================
// MILESTONE RELEASE VERSION CLI (scripts/release-version.mjs)
//
// Two modes:
//   node scripts/release-version.mjs v0.9.0 --github-output
//   node scripts/release-version.mjs v1.0.0-rc.1 --github-output
//   node scripts/release-version.mjs --main-build --github-output
//
// Tag mode validates a production milestone: the tag must equal the
// authoritative public version in package.json (strict MAJOR.MINOR.PATCH or
// MAJOR.MINOR.PATCH-rc.N), move forward from the previous release (including
// RC ordering) and carry a versionCode above the last distributed build.
// The Android versionCode is the explicit integer `package.json`
// `androidVersionCode`, not the git commit count, so fresh/shallow clones are
// deterministic. Main-build mode is the signed build-only path on the approved
// main commit: no tag, no publication, versionName `0.0.0-main.<versionCode>`,
// and a versionCode that still strictly exceeds the migration floor and latest
// GitHub Release.
//
// Fail closed on a missing previous release in history, a non-descendant
// release line, a non-increasing versionCode, a semantic downgrade, a tag that
// does not match package.json or an invalid tag.
// =============================================================================
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { validateBuildOnlyVersion, validateRelease } from './lib/release-version.mjs';

const args = process.argv.slice(2);
const mainBuild = args.includes('--main-build');
const tag = mainBuild ? null : args[0];
let publicVersion = null;
let packageVersionCode = null;
try {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  publicVersion = pkg.version;
  packageVersionCode = pkg.androidVersionCode;
} catch (error) {
  console.error(`release version: cannot read package.json version sources: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : null;
};
const previousTagArg = option('--previous-tag');
const previousCodeArg = option('--previous-code') ?? option('--previous-count');
const githubOutput = args.includes('--github-output');

function fail(message) {
  console.error(`release version: ${message}`);
  process.exit(1);
}

function git(...gitArgs) {
  return execFileSync('git', gitArgs, { encoding: 'utf8' }).trim();
}

if (!mainBuild && !tag) {
  fail('usage: node scripts/release-version.mjs <vMAJOR.MINOR.PATCH> [--github-output] OR --main-build [--github-output]');
}

const versionCode = packageVersionCode;

// Fail fast on the tag, versionCode and shipped-version floor before any git
// or API lookup.
const firstPass = mainBuild
  ? validateBuildOnlyVersion({ versionCode })
  : validateRelease({ tag: String(tag), versionCode, publicVersion });
if (firstPass.errors.length) {
  for (const error of firstPass.errors) console.error(`release version: ${error}`);
  process.exit(1);
}

let head;
try {
  head = git('rev-parse', 'HEAD');
} catch (error) {
  fail(`cannot read the checked-out commit: ${error instanceof Error ? error.message : String(error)}`);
}
if (process.env.GITHUB_SHA && process.env.GITHUB_SHA !== head) {
  fail(`GITHUB_SHA ${process.env.GITHUB_SHA} does not match the checked-out commit ${head}`);
}

/** @type {{tag:string, versionCode:number}|null} */
let previous = null;
try {
  let previousTag = previousTagArg;
  let previousCode = previousCodeArg == null ? null : Number(previousCodeArg);
  if (!previousTag) {
    // The workflow supplies GH_TOKEN. No previous release is allowed only when
    // the API proves the release list is empty; an API failure is not "empty".
    // A build-only manual run for an already-published tag excludes its own
    // release from the ordering comparison; main builds have no tag to exclude.
    const listed = JSON.parse(execFileSync('gh', [
      'release', 'list', '--exclude-drafts', '--limit', '100', '--json', 'tagName',
    ], { encoding: 'utf8' }));
    previousTag = listed
      .map((release) => release.tagName)
      .find((name) => name && name !== tag) || null;
  }
  if (previousTag) {
    if (previousCode == null) {
      try {
        previousCode = Number(JSON.parse(git('show', `${previousTag}:package.json`)).androidVersionCode);
      } catch {
        fail(`previous release ${previousTag} has no readable package.json androidVersionCode`);
      }
    }
    if (!Number.isInteger(previousCode) || previousCode < 1) {
      fail(`previous release ${previousTag} has no valid explicit versionCode`);
    }
    try {
      git('merge-base', '--is-ancestor', `${previousTag}^{commit}`, 'HEAD');
    } catch {
      fail(`previous release ${previousTag} is not an ancestor of the current commit; the release line must move forward on main`);
    }
    previous = { tag: previousTag, versionCode: Number(previousCode) };
  }
} catch (error) {
  fail(`cannot resolve the previous release: ${error instanceof Error ? error.message : String(error)}`);
}

const result = mainBuild
  ? validateBuildOnlyVersion({ versionCode, previous })
  : validateRelease({ tag: String(tag), versionCode, previous, publicVersion });
if (result.errors.length) {
  for (const error of result.errors) console.error(`release version: ${error}`);
  process.exit(1);
}

console.log(`${mainBuild ? 'build-only main' : 'milestone'} version: ${result.versionName} (versionCode ${result.versionCode}; previous ${previous ? `${previous.tag} (${previous.versionCode})` : 'none'})`);
if (githubOutput) {
  const output = process.env.GITHUB_OUTPUT;
  if (!output) fail('--github-output requires GITHUB_OUTPUT');
  appendFileSync(output, [
    `version_name=${result.versionName}`,
    `version_code=${result.versionCode}`,
    `prerelease=${result.prerelease}`,
    `mode=${mainBuild ? 'main' : 'tag'}`,
    '',
  ].join('\n'));
} else {
  console.log(JSON.stringify({
    mode: mainBuild ? 'main' : 'tag',
    tag: tag ?? null,
    sourceCommit: head,
    versionName: result.versionName,
    versionCode: result.versionCode,
    prerelease: result.prerelease,
    previousTag: previous?.tag ?? null,
    previousVersionCode: previous?.versionCode ?? null,
  }));
}
