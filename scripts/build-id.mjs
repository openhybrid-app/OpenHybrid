// @ts-check
// =============================================================================
// INTERNAL BUILD IDENTIFIER (scripts/build-id.mjs)
//
// The public semantic version (package.json / APP_VERSION) identifies a
// production release. The internal build identifier identifies the exact
// shipped web/Android application bytes that are actually running.
//
// It is a deterministic content digest over every precached runtime asset
// except this generated module itself. Because the same source tree is staged
// for Cloudflare Workers (PWA) and copied into the Android APK/AAB, both
// platforms show the same identifier for the same shipped build. Local/internal
// builds can share a public version while their content digest differs.
//
//   node scripts/build-id.mjs         # regenerate js/build-info.js
//   node scripts/build-id.mjs --check # exit 1 if js/build-info.js is stale
//
// Run after changing shipped JS/CSS/HTML/assets, before `npm run precache:gen`.
// =============================================================================
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeRequiredAssets } from './gen-precache.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BUILD_INFO_PATH = 'js/build-info.js';
export const BUILD_INFO_ASSET = './js/build-info.js';
export const BUILD_ID_PATTERN = /^b[0-9a-f]{12}$/;

/**
 * Content hash over the shipped runtime assets, excluding the generated build
 * info module (which would otherwise hash itself).
 * @param {string[]} assets
 * @param {string} root
 * @returns {string}
 */
export function computeBuildId(assets, root = ROOT) {
  const digest = createHash('sha256');
  for (const asset of [...assets].filter((item) => item !== BUILD_INFO_ASSET).sort()) {
    digest.update(asset);
    digest.update('\0');
    if (asset !== './') {
      digest.update(readFileSync(path.join(root, asset.replace(/^\.\//, ''))));
      digest.update('\0');
    }
  }
  return `b${digest.digest('hex').slice(0, 12)}`;
}

/** @param {string} buildId */
export function renderBuildInfo(buildId) {
  return `// GENERATED — do not hand-edit. Run: node scripts/build-id.mjs\n`
    + `// Internal build identifier: content digest of the shipped runtime assets.\n`
    + `export const APP_BUILD_ID = '${buildId}';\n`;
}

function main() {
  const check = process.argv.includes('--check');
  const assetPath = path.join(ROOT, BUILD_INFO_PATH);
  const buildId = computeBuildId(computeRequiredAssets());
  if (!BUILD_ID_PATTERN.test(buildId)) throw new Error(`invalid build identifier: ${buildId}`);
  const next = renderBuildInfo(buildId);
  const current = existsSync(assetPath) ? readFileSync(assetPath, 'utf8') : '';
  if (current === next) {
    console.log(`internal build identifier is up to date: ${buildId}`);
    return;
  }
  if (check) {
    console.error(
      `internal build identifier is STALE in ${BUILD_INFO_PATH} (expected ${buildId}).\n`
      + 'Run: node scripts/build-id.mjs',
    );
    process.exit(1);
  }
  writeFileSync(assetPath, next);
  console.log(`internal build identifier regenerated: ${buildId}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
