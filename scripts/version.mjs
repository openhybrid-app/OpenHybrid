// @ts-check
// =============================================================================
// PUBLIC VERSION SOURCE CHECK (scripts/version.mjs)
//
// package.json `version` is the single authoritative public semantic version
// (strict MAJOR.MINOR.PATCH or pre-1.0/stable release candidate
// MAJOR.MINOR.PATCH-rc.N). Everything else is a checked mirror:
//   • package-lock.json top-level + root package version (npm metadata)
//   • js/constants.js APP_VERSION (baked into the running PWA/APK bundle and
//     displayed under Settings → App & support, alongside the separately
//     generated content-derived APP_BUILD_ID in js/build-info.js)
//   • package.json `androidVersionCode` is the single authoritative explicit
//     Android versionCode (independent of git commit count).
//   • android/app/build.gradle.kts derives its default versionName and
//     versionCode from package.json; release builds override them with the
//     verified guard values.
//
// Run by `npm run verify` and by the release guard before every build.
//
//   node scripts/version.mjs --check
// =============================================================================
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateVersionSources } from './lib/release-version.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function readVersionSources(root = ROOT) {
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  const constants = readFileSync(path.join(root, 'js/constants.js'), 'utf8');
  const appMatch = /export const APP_VERSION = ['"]([^'"]+)['"];/.exec(constants);
  const gradle = readFileSync(path.join(root, 'android/app/build.gradle.kts'), 'utf8');
  const androidUsesPackageJson =
    /rootProject\.file\("\.\.\/package\.json"\)\s*\.readText\(\)/.test(gradle)
    && /versionName\s*=\s*System\.getenv\("VERSION_NAME"\)\s*\?:\s*packageVersion/.test(gradle);
  const androidUsesPackageVersionCode =
    gradle.includes('androidVersionCode')
    && /versionCode\s*=\s*System\.getenv\("VERSION_CODE"\)\?\.toIntOrNull\(\)\s*\?:\s*packageVersionCode/.test(gradle);
  return {
    packageVersion: pkg?.version,
    packageVersionCode: pkg?.androidVersionCode,
    appVersion: appMatch?.[1] ?? null,
    lockVersion: lock?.version,
    lockRootVersion: lock?.packages?.['']?.version,
    androidUsesPackageJson,
    androidUsesPackageVersionCode,
  };
}

function main() {
  const args = process.argv.slice(2);
  if (!args.includes('--check')) {
    console.error('usage: node scripts/version.mjs --check');
    process.exit(2);
  }
  const result = validateVersionSources(readVersionSources());
  if (result.errors.length) {
    console.error('version check FAILED:');
    for (const error of result.errors) console.error(`  - ${error}`);
    process.exit(1);
  }
  console.log(`version check passed: openHybrid ${result.version} (Android versionCode ${result.versionCode}; package.json, package-lock.json, js/constants.js, Android defaults)`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
