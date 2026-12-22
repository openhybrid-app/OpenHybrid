// @ts-check
// =============================================================================
// CHANGE CLASSIFICATION (scripts/lib/change-classification.mjs)
//
// The ONE documentation-only allowlist used by CI and its tests. A change set is
// documentation-only only when every path is a root development document or
// lives under `docs/`. Anything else — shipped assets, package files, workflows,
// scripts, tests, Android — requires the full verification suite.
//
// FAIL CLOSED: an empty diff, a missing/zero base, a malformed SHA, a path with
// traversal or an unreadable diff is NOT documentation-only. The aggregate job
// recomputes this classification independently instead of trusting the job
// output, so a wrong or skipped classifier cannot produce a green result.
// =============================================================================
import { execFileSync } from 'node:child_process';

/**
 * Root documents that are not part of the staged web root or Android bundle.
 * NOTICE.md and LICENSES/** are deliberately absent: they ship and are
 * precached, so changing them requires the full suite.
 */
export const DOCS_ONLY_ROOT_FILES = Object.freeze([
  'ACCEPTANCE_CRITERIA.md',
  'AGENTS.md',
  'ARCHITECTURE.md',
  'CLAUDE.md',
  'DESIGN_SYSTEM.md',
  'HANDOFF.md',
  'PRODUCT.md',
  'README.md',
  'ROADMAP.md',
  'SECURITY.md',
]);

const DOCS_ONLY_ROOT = new Set(DOCS_ONLY_ROOT_FILES);

/** @param {unknown} value */
export function isCommitSha(value) {
  return typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
}

/** @param {unknown} file */
export function isDocsOnlyPath(file) {
  if (typeof file !== 'string' || !file || file.startsWith('/') || file.includes('\\') || file.endsWith('/')) {
    return false;
  }
  const parts = file.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) return false;
  if (DOCS_ONLY_ROOT.has(file)) return true;
  return parts.length > 1 && parts[0] === 'docs';
}

/**
 * @param {ReadonlyArray<string>} files
 * @returns {{docsOnly:boolean, reason:string}}
 */
export function classifyChangedPaths(files) {
  if (!Array.isArray(files) || files.length === 0) {
    return { docsOnly: false, reason: 'no changed files; full verification is required' };
  }
  for (const file of files) {
    if (!isDocsOnlyPath(file)) {
      return { docsOnly: false, reason: `${String(file)} is not a documentation-only path` };
    }
  }
  return { docsOnly: true, reason: `${files.length} documentation file(s)` };
}

/**
 * Read the exact changed paths between two commits. `--no-renames` exposes both
 * sides of a rename, so moving a shipped file into `docs/` cannot hide the
 * deletion.
 * @param {string} base
 * @param {string} head
 * @param {{cwd?:string}} [options]
 * @returns {string[]}
 */
export function readChangedPaths(base, head, { cwd = process.cwd() } = {}) {
  if (!isCommitSha(base) || !isCommitSha(head)) {
    throw new Error('base and head must be full 40-character commit SHAs');
  }
  if (/^0+$/.test(base)) throw new Error('base commit is missing');
  const output = execFileSync('git', ['diff', '--name-only', '--no-renames', base, head], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  });
  return output.split('\n').map((line) => line.trim()).filter(Boolean);
}

/**
 * @param {string} base
 * @param {string} head
 * @param {{cwd?:string}} [options]
 * @returns {{docsOnly:boolean, reason:string, files:string[]}}
 */
export function classifyGitDiff(base, head, options = {}) {
  try {
    const files = readChangedPaths(base, head, options);
    return { ...classifyChangedPaths(files), files };
  } catch (error) {
    return {
      docsOnly: false,
      reason: `cannot classify the diff: ${error instanceof Error ? error.message : String(error)}`,
      files: [],
    };
  }
}
