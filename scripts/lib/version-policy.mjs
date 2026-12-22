// @ts-check
// =============================================================================
// PRODUCTION VERSION PROGRESSION POLICY (scripts/lib/version-policy.mjs)
//
// Every production application update must carry a new public semantic version.
// In this repository, merging to `main` deploys the staged PWA to Cloudflare
// Workers, so any pull request that changes shipped web assets (`WEB_ROOT_ALLOWLIST`)
// or bundled Android production sources must increase `package.json` `version`
// over its base commit. Documentation-only, tests-only and internal tooling
// changes do not need a public version bump. Branch/local/internal builds may
// share a public version while carrying distinct content-derived build ids.
//
// The one-time transition from the old unversioned `1.0.0` placeholder to the
// initial pre-1.0 semantic baseline `0.9.0` is explicit. After `0.9.0`, versions
// must strictly increase (including `-rc.N` ordering).
// =============================================================================
import { compareVersions, parsePublicVersion } from './release-version.mjs';
import { WEB_ROOT_ALLOWLIST } from '../stage-web-root.mjs';

/** Old package.json placeholder before semantic versioning existed. */
export const LEGACY_UNVERSIONED_PLACEHOLDER = '1.0.0';
/** Initial pre-1.0 semantic baseline for the V3/Settings/Sex/versioning release. */
export const INITIAL_PRE_ONE_BASELINE = '0.9.0';

const WEB_ROOT_FILES = new Set(WEB_ROOT_ALLOWLIST);
const WEB_ROOT_DIRECTORIES = WEB_ROOT_ALLOWLIST.filter((entry) => !/\.[^/]+$/.test(entry));

/**
 * True when a repository-relative path is bundled into the shipped PWA or
 * Android application. `.github/`, `scripts/`, `tests/`, docs and root
 * development documents are not shipped.
 * @param {unknown} file
 */
export function isProductionChangePath(file) {
  if (typeof file !== 'string' || !file || file.startsWith('/') || file.includes('\\')) return false;
  if (WEB_ROOT_FILES.has(file)) return true;
  if (WEB_ROOT_DIRECTORIES.some((dir) => file.startsWith(`${dir}/`))) return true;
  if (file === 'android/app/build.gradle.kts') return true;
  if (file === 'android/app/proguard-rules.pro') return true;
  if (file.startsWith('android/app/src/main/') && !file.startsWith('android/app/src/main/assets/www/')) return true;
  return false;
}

/**
 * @param {string[]} changedFiles
 * @returns {string[]}
 */
export function productionChangePaths(changedFiles) {
  return (Array.isArray(changedFiles) ? changedFiles : []).filter(isProductionChangePath);
}

/**
 * Validate base -> head public version progression for a change set.
 * @param {{baseVersion:unknown, headVersion:unknown, baseVersionCode?:unknown,
 *   headVersionCode?:unknown, changedFiles:string[], allowLegacyTransition?:boolean}} input
 * @returns {{errors:string[], productionFiles:string[], bumped:boolean, codeBumped:boolean, initialBaselineTransition:boolean}}
 */
export function validateVersionProgression({
  baseVersion, headVersion, baseVersionCode, headVersionCode, changedFiles, allowLegacyTransition = false,
}) {
  const errors = [];
  const base = parsePublicVersion(baseVersion);
  const head = parsePublicVersion(headVersion);
  if (!base) errors.push(`base package.json version ${JSON.stringify(baseVersion)} is not a valid public semantic version`);
  if (!head) errors.push(`head package.json version ${JSON.stringify(headVersion)} is not a valid public semantic version`);
  if (!base || !head) return { errors, productionFiles: [], bumped: false, codeBumped: false, initialBaselineTransition: false };
  const baseCode = Number(baseVersionCode);
  const headCode = Number(headVersionCode);
  if (baseVersionCode !== undefined && (!Number.isInteger(baseCode) || baseCode < 1)) {
    errors.push(`base package.json androidVersionCode ${JSON.stringify(baseVersionCode)} must be a positive integer`);
  }
  if (headVersionCode !== undefined && (!Number.isInteger(headCode) || headCode < 1)) {
    errors.push(`head package.json androidVersionCode ${JSON.stringify(headVersionCode)} must be a positive integer`);
  }
  const hasCodes = baseVersionCode !== undefined && headVersionCode !== undefined;
  const codeBumped = hasCodes && Number.isInteger(baseCode) && Number.isInteger(headCode) && headCode > baseCode;
  if (hasCodes && Number.isInteger(baseCode) && Number.isInteger(headCode) && headCode < baseCode) {
    errors.push(`androidVersionCode moved backwards from ${baseCode} to ${headCode}; it must never be reset or reused`);
  }

  const productionFiles = productionChangePaths(changedFiles);
  if (productionFiles.length > 0 && hasCodes && Number.isInteger(baseCode) && Number.isInteger(headCode) && !codeBumped) {
    errors.push(`production application files changed without increasing package.json androidVersionCode above ${baseCode}`);
  }
  const initialBaselineTransition = allowLegacyTransition
    && base.version === LEGACY_UNVERSIONED_PLACEHOLDER
    && head.version === INITIAL_PRE_ONE_BASELINE;

  if (head.version === base.version) {
    if (productionFiles.length > 0) {
      errors.push(
        `production application files changed without a public version bump: `
        + `${productionFiles.slice(0, 6).join(', ')}${productionFiles.length > 6 ? ', …' : ''} `
        + `(package.json version is still ${base.version}). `
        + 'Increase PATCH for fixes/refinements or MINOR for features/redesigns.',
      );
    }
    return { errors, productionFiles, bumped: false, codeBumped, initialBaselineTransition };
  }

  const comparison = compareVersions(head, base);
  if (initialBaselineTransition) {
    return { errors, productionFiles, bumped: true, codeBumped, initialBaselineTransition: true };
  }
  if (comparison < 0) {
    errors.push(
      `public version moved backwards from ${base.version} to ${head.version}; `
      + `production versions must strictly increase (${base.version} -> PATCH/MINOR/MAJOR or RC of a later version).`,
    );
  } else if (comparison === 0) {
    errors.push(`public version ${head.version} must differ from base ${base.version}`);
  }
  return { errors, productionFiles, bumped: comparison > 0, codeBumped, initialBaselineTransition };
}
