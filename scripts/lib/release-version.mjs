// @ts-check
// =============================================================================
// SEMANTIC VERSIONING + RELEASE VALIDATION
// (scripts/lib/release-version.mjs)
//
// Public versions use strict SemVer 2.0: MAJOR.MINOR.PATCH or a release
// candidate MAJOR.MINOR.PATCH-rc.N (package.json is authoritative;
// `scripts/version.mjs --check` keeps the JS/Android/lockfile mirrors synced).
// OpenHybrid stays in 0.x pre-1.0 development until the approved roadmap and
// release-readiness gates are complete; v1.0.0 is reserved for the first
// complete, stable public GitHub release.
//
// A production Android/GitHub release is an annotated tag `v<public version>`
// on `main` whose version equals the public version source. package.json also
// declares the explicit integer `androidVersionCode` (single authoritative
// source): it must exceed the migration baseline floor and every previous
// GitHub Release, and is independent of git commit count so fresh/shallow
// clones cannot regress it. Build-only `0.0.0-main.<versionCode>` artifacts are
// internal and separate from both the public version and the content-derived
// internal build identifier shown in Settings.
//
// Pure functions only; the CLI and workflow supply the commit counts and the
// previous release tag. Errors are returned, never thrown, so the workflow can
// fail closed with a readable message.
// =============================================================================

/** Migration baseline floor from docs/RELEASES.md (1646, last distributed
 * private build before the fresh public identity). Never reset or decrease;
 * the fresh identity starts at explicit package.json androidVersionCode 1647. */
export const LAST_SHIPPED_VERSION_CODE = 1646;

/** The independent public OpenHybrid Android identity. */
export const RELEASE_APPLICATION_ID = 'app.openhybrid.android';
export const RELEASE_CERTIFICATE_SHA256 = '48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7';

const CORE = '(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)';
const RC_SUFFIX = '(?:-rc\\.([1-9]\\d*))?';
const TAG_PATTERN = new RegExp(`^v${CORE}${RC_SUFFIX}$`);
const PUBLIC_VERSION_PATTERN = new RegExp(`^${CORE}${RC_SUFFIX}$`);

/**
 * Build the parsed-version record shared by public versions and release tags.
 * @param {string} version
 * @param {RegExpExecArray} match
 */
function parsedVersion(version, match) {
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (![major, minor, patch].every(Number.isSafeInteger)) return null;
  const prerelease = match[4] ? `rc.${Number(match[4])}` : null;
  return { version, versionName: version, major, minor, patch, prerelease };
}

/**
 * Parse a bare public semantic version (`0.9.0` or `1.0.0-rc.1`, no leading
 * `v`, strict SemVer core with optional `-rc.N` release-candidate suffix).
 * @param {unknown} value
 * @returns {{version:string, versionName:string, major:number, minor:number, patch:number, prerelease:string|null}|null}
 */
export function parsePublicVersion(value) {
  const text = typeof value === 'string' ? value : '';
  const match = PUBLIC_VERSION_PATTERN.exec(text);
  if (!match) return null;
  return parsedVersion(text, match);
}

/**
 * Verify the public version and every derived mirror stay in lockstep.
 * package.json is the single authoritative source; the others are derived and
 * checked in `npm run verify` (and again in the release guard).
 * @param {{packageVersion:unknown, appVersion:unknown, lockVersion:unknown,
 *   lockRootVersion?:unknown, androidUsesPackageJson?:boolean}} sources
 * @returns {{errors:string[], version:string|null, parsed:{major:number,minor:number,patch:number,prerelease:string|null}|null}}
 */
export function validateVersionSources({
  packageVersion, packageVersionCode, appVersion, lockVersion, lockRootVersion = lockVersion,
  androidUsesPackageJson = true, androidUsesPackageVersionCode = true,
}) {
  const errors = [];
  const parsed = parsePublicVersion(packageVersion);
  if (!parsed) {
    errors.push(`package.json version ${JSON.stringify(packageVersion)} must be strict MAJOR.MINOR.PATCH or MAJOR.MINOR.PATCH-rc.N (no leading v or other suffix)`);
  }
  if (!Number.isInteger(packageVersionCode) || packageVersionCode < 1) {
    errors.push('package.json androidVersionCode must be a positive integer (single explicit Android versionCode source)');
  } else if (packageVersionCode <= LAST_SHIPPED_VERSION_CODE) {
    errors.push(`package.json androidVersionCode ${packageVersionCode} must exceed the migration baseline floor ${LAST_SHIPPED_VERSION_CODE}`);
  }
  if (appVersion !== packageVersion) {
    errors.push(`js/constants.js APP_VERSION ${JSON.stringify(appVersion)} must match package.json ${JSON.stringify(packageVersion)}`);
  }
  if (lockVersion !== packageVersion) {
    errors.push(`package-lock.json version ${JSON.stringify(lockVersion)} must match package.json ${JSON.stringify(packageVersion)}`);
  }
  if (lockRootVersion !== packageVersion) {
    errors.push(`package-lock.json packages[""].version ${JSON.stringify(lockRootVersion)} must match package.json ${JSON.stringify(packageVersion)}`);
  }
  if (!androidUsesPackageJson) {
    errors.push('android/app/build.gradle.kts default versionName must read package.json (VERSION_NAME still overrides in release builds)');
  }
  if (!androidUsesPackageVersionCode) {
    errors.push('android/app/build.gradle.kts default versionCode must read package.json androidVersionCode');
  }
  return {
    errors,
    version: parsed?.version ?? null,
    versionCode: Number.isInteger(packageVersionCode) ? packageVersionCode : null,
    parsed: parsed ? {
      major: parsed.major, minor: parsed.minor, patch: parsed.patch, prerelease: parsed.prerelease,
    } : null,
  };
}

/**
 * Parse a release tag `v<public version>` (`v0.9.0` or `v1.0.0-rc.1`).
 * @param {unknown} tag
 * @returns {{tag:string, versionName:string, major:number, minor:number, patch:number, prerelease:string|null}|null}
 */
export function parseReleaseTag(tag) {
  const value = typeof tag === 'string' ? tag : '';
  const match = TAG_PATTERN.exec(value);
  if (!match) return null;
  const parsed = parsedVersion(value.slice(1), match);
  if (!parsed) return null;
  return {
    tag: value,
    versionName: parsed.versionName,
    major: parsed.major,
    minor: parsed.minor,
    patch: parsed.patch,
    prerelease: parsed.prerelease,
  };
}

/**
 * Compare semver values (including `-rc.N`); stable > its own candidates and
 * higher core versions > lower core versions.
 * @param {{major:number, minor:number, patch:number, prerelease?:string|null}} a
 * @param {{major:number, minor:number, patch:number, prerelease?:string|null}} b
 * @returns {number} negative when a < b, zero when equal, positive when a > b
 */
export function compareVersions(a, b) {
  const core = (a.major - b.major) || (a.minor - b.minor) || (a.patch - b.patch);
  if (core !== 0) return core;
  const aPre = /** @type {string|null} */ (a.prerelease ?? null);
  const bPre = /** @type {string|null} */ (b.prerelease ?? null);
  if (aPre === bPre) return 0;
  if (aPre === null) return 1;
  if (bPre === null) return -1;
  const left = aPre.split('.');
  const right = bPre.split('.');
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    if (index >= left.length) return -1;
    if (index >= right.length) return 1;
    if (left[index] === right[index]) continue;
    const leftNumeric = /^\d+$/.test(left[index]);
    const rightNumeric = /^\d+$/.test(right[index]);
    if (leftNumeric && rightNumeric) return Number(left[index]) - Number(right[index]);
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
    return left[index] < right[index] ? -1 : 1;
  }
  return 0;
}

/**
 * @typedef {Object} PreviousRelease
 * @property {string} tag
 * @property {number} versionCode
 */

/**
 * Validate one production release against the public version source, the last
 * shipped build and the previous GitHub Release. The caller must already have
 * proven the tag is on main.
 *
 * @param {{tag:string, versionCode:number, previous?:PreviousRelease|null,
 *   floor?:number, publicVersion?:string|null}} input
 * @returns {{errors:string[], versionName:string|null, versionCode:number, prerelease:boolean}}
 */
export function validateRelease({ tag, versionCode, previous = null, floor = LAST_SHIPPED_VERSION_CODE, publicVersion = null }) {
  const errors = [];
  const parsed = parseReleaseTag(tag);
  if (!parsed) {
    errors.push(`tag ${String(tag)} must match vMAJOR.MINOR.PATCH or vMAJOR.MINOR.PATCH-rc.N with no leading zeros`);
  }
  if (publicVersion != null) {
    const publicParsed = parsePublicVersion(publicVersion);
    if (!publicParsed) {
      errors.push(`public version ${JSON.stringify(publicVersion)} must be strict MAJOR.MINOR.PATCH or MAJOR.MINOR.PATCH-rc.N`);
    } else if (parsed && parsed.versionName !== publicParsed.versionName) {
      errors.push(`tag ${tag} must equal the public application version v${publicParsed.versionName} from package.json`);
    }
  }
  if (!Number.isInteger(versionCode) || versionCode < 1) {
    errors.push('versionCode must be a positive integer');
  } else if (versionCode <= floor) {
    errors.push(`versionCode ${versionCode} must exceed the last shipped build ${floor}`);
  }

  if (previous) {
    const previousParsed = parseReleaseTag(previous.tag);
    if (!previousParsed) {
      errors.push(`previous release tag ${String(previous.tag)} is not a vMAJOR.MINOR.PATCH or vMAJOR.MINOR.PATCH-rc.N tag`);
    } else if (parsed && compareVersions(parsed, previousParsed) <= 0) {
      errors.push(`tag ${tag} must be a later semantic version than ${previous.tag}`);
    }
    if (!Number.isInteger(previous.versionCode) || previous.versionCode < 1) {
      errors.push(`previous release ${String(previous.tag)} has no valid versionCode`);
    } else if (Number.isInteger(versionCode) && versionCode <= previous.versionCode) {
      errors.push(`versionCode ${versionCode} must exceed the previous release ${previous.versionCode}`);
    }
  }

  return {
    errors,
    versionName: parsed ? parsed.versionName : null,
    versionCode,
    // Pre-1.0.0 and release-candidate milestones are GitHub pre-releases. Only
    // the first complete stable v1.0.0 (or later) is a full public release.
    prerelease: parsed ? parsed.major === 0 || Boolean(parsed.prerelease) : false,
  };
}


/**
 * Validate a signed build-only run on the approved main commit. There is no
 * milestone tag and no publication: the versionCode must still strictly exceed
 * the last signed build and the latest GitHub Release so newly distributed
 * build-only artifacts cannot collide with a milestone.
 *
 * @param {{versionCode:number, previous?:PreviousRelease|null, floor?:number}} input
 * @returns {{errors:string[], versionName:string|null, versionCode:number, prerelease:boolean}}
 */
export function validateBuildOnlyVersion({ versionCode, previous = null, floor = LAST_SHIPPED_VERSION_CODE }) {
  const errors = [];
  if (!Number.isInteger(versionCode) || versionCode < 1) {
    errors.push('versionCode must be a positive integer');
  } else if (versionCode <= floor) {
    errors.push(`versionCode ${versionCode} must exceed the last shipped build ${floor}`);
  }
  if (previous) {
    if (!Number.isInteger(previous.versionCode) || previous.versionCode < 1) {
      errors.push(`previous release ${String(previous.tag)} has no valid versionCode`);
    } else if (Number.isInteger(versionCode) && versionCode <= previous.versionCode) {
      errors.push(`versionCode ${versionCode} must exceed the previous release ${previous.versionCode}`);
    }
  }
  return {
    errors,
    versionName: Number.isInteger(versionCode) && versionCode > 0 ? `0.0.0-main.${versionCode}` : null,
    versionCode,
    prerelease: false,
  };
}
