// =============================================================================
// DOC LINKS — every path the entry docs name must resolve
//
// The drift audit found a threat-model reference to `scripts/check-precache.mjs`
// (never existed) and to a device checklist that had been split into six. A
// reader following either wastes a detour; an agent may conclude a guard exists
// when it does not.
//
// Scope is the documents a new contributor or agent reads first. Historical
// audits and the archive are excluded on purpose: they are date-stamped evidence
// and rewriting their references would rewrite history.
//
// Resolution accepts a bare file name (the briefs legitimately write
// `views/view-pulse.js` as shorthand) but the FILE must exist somewhere in the
// repo. A name that exists nowhere is rot.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const DOCS = [
  'AGENTS.md',
  'CLAUDE.md',
  'README.md',
  'PRODUCT.md',
  'DESIGN_SYSTEM.md',
  'ARCHITECTURE.md',
  'ROADMAP.md',
  'HANDOFF.md',
  'ACCEPTANCE_CRITERIA.md',
  'docs/ENGINEERING_CONTRACTS.md',
  '.github/PULL_REQUEST_TEMPLATE.md',
  'docs/ARCHITECTURE_DECISIONS.md',
  'docs/EXERCISE_LIBRARY.md',
  'docs/IMPROVEMENT_ROADMAP.md',
  'docs/security/webview-threat-model.md',
  'docs/versioning.md',
];

/**
 * Paths a doc deliberately names but which are not on `main`. Each entry states
 * why, so the next reader can decide whether the sentence or the code moved.
 */
const DELIBERATE = new Map([
  ['js/home/activity-calendar.js', 'named in the sentence "The old … was removed"'],
  ['js/dashboard.js', 'retired pre-v2 module, named in the delivered-foundations history'],
  ['view-reports.js', 'retired view, named in the pre-v2 backlog'],
  ['training-context-focus.js', 'retired plan file, named in the pre-v2 backlog'],
  ['collections.js', 'retired module, named in the pre-v2 backlog'],
]);

const EXCLUDE_DIRS = new Set(['node_modules', '.git', '_archive']);

function walk(dir = '') {
  const out = [];
  for (const entry of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!EXCLUDE_DIRS.has(rel) && !EXCLUDE_DIRS.has(entry.name)) out.push(...walk(rel));
    } else out.push(rel);
  }
  return out;
}

const BASENAMES = new Set(walk().map((file) => path.basename(file)));
const ROOT_HINTS = ['', 'js/', 'docs/', 'scripts/', 'tests/', 'android/', 'css/'];

function resolve(reference) {
  return ROOT_HINTS.some((hint) => exists(path.join(ROOT, hint + reference)));
}

function exists(file) {
  try { readFileSync(file); return true; } catch { return false; }
}

/** Backticked paths with a source extension, minus line/column suffixes. */
function references(text) {
  const out = new Set();
  for (const match of text.matchAll(/`([A-Za-z0-9_@./~-]+\.(?:js|mjs|css|html|json|md|kt|kts|ya?ml))(?::[0-9,\-]+)?`/g)) {
    const reference = match[1];
    if (reference.includes('...') || reference.startsWith('~')) continue;
    out.add(reference);
  }
  return out;
}

test('every path the entry docs name resolves', () => {
  const dead = [];
  for (const doc of DOCS) {
    const text = readFileSync(path.join(ROOT, doc), 'utf8');
    for (const reference of references(text)) {
      if (DELIBERATE.has(reference)) continue;
      if (resolve(reference)) continue;
      if (BASENAMES.has(path.basename(reference))) continue;
      dead.push(`${doc}: ${reference}`);
    }
  }
  assert.deepEqual(dead, [], `documented paths that exist nowhere:\n${dead.join('\n')}`);
});

test('a deliberate exception is still a real reference', () => {
  // If the file comes back (or the name is typo'd), the exception is stale and
  // must be removed rather than quietly allowing a second dead reference.
  for (const [reference, why] of DELIBERATE) {
    assert.ok(why.length > 10, `${reference} needs a stated reason`);
    assert.equal(resolve(reference) || BASENAMES.has(path.basename(reference)), false,
      `${reference} resolves again — remove its exception from DELIBERATE`);
  }
});

test('root agent documentation links, including visual references, resolve exactly', () => {
  const rootDocs = ['AGENTS.md', 'CLAUDE.md', 'README.md', 'PRODUCT.md', 'DESIGN_SYSTEM.md', 'ARCHITECTURE.md', 'ROADMAP.md', 'HANDOFF.md', 'ACCEPTANCE_CRITERIA.md'];
  const missing = [];
  for (const doc of rootDocs) {
    const text = readFileSync(path.join(ROOT, doc), 'utf8');
    for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = match[1].split('#')[0];
      if (!target || /^[a-z]+:/i.test(target) || target.startsWith('//')) continue;
      if (!exists(path.resolve(ROOT, path.dirname(doc), target))) missing.push(`${doc}: ${target}`);
    }
  }
  assert.deepEqual(missing, [], `missing root-doc links:\n${missing.join('\n')}`);
});
