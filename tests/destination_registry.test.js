// =============================================================================
// DESTINATION REGISTRY RATCHET (roadmap §24 / N0a)
//
// `js/navigation/destinations.js` is the ONE declaration of where a tap can go.
// This test keeps it honest in both directions:
//   • every tap intent in shipped source is declared (no undeclared control);
//   • every declaration still exists in source (no stale entries);
//   • every destination a control can reach is a declared screen, with a Back
//     target that is itself declared;
//   • a destination no control reaches is listed in `DECLARED_ORPHANS`, and
//     that list may only shrink — it is the debt the tap-map audit pays down.
//
// The inventory is read from source, not hand-counted. Two sources are
// combined: literal `data-action` markup/`dataset.action` assignments, and
// `action === '…'` handler literals (which is where dynamically composed ids
// appear). `load-up` is a progression-rule value in `js/engine.js`, not a tap.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ACTION_INTENTS,
  DECLARED_ORPHANS,
  DESTINATIONS,
  DYNAMIC_NAVIGATE,
  MODULE_GATES,
  SETTINGS_CATEGORY_DESTINATIONS,
  SETTINGS_PAGE_DESTINATIONS,
  SHEET_ROOTS,
  TAB_TARGETS,
  destinationById,
  entryActionsFor,
  resolveAction,
} from '../js/navigation/destinations.js';

test('every declared live sheet has exactly one observation root', () => {
  const sheets = DESTINATIONS.filter((d) => d.kind === 'sheet' && d.status === 'live').map((d) => d.id).sort();
  assert.deepEqual(Object.keys(SHEET_ROOTS).sort(), sheets);
  assert.equal(new Set(Object.values(SHEET_ROOTS)).size, sheets.length);
});
import { SETTINGS_PAGES } from '../js/settings/registry.js';
import { SETTINGS_CATEGORIES, SETTINGS_CATEGORY_BY_PAGE } from '../js/settings/categories.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Handler literals that are values of something other than a tap. */
const NON_TAP_VALUES = new Set(['load-up', 'hold', 'rep-up', 'maintain', 'manual-selection', 'resume']);

function sourceFiles() {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (['node_modules', '_archive', 'vendor', '.git', 'assets'].includes(entry.name)) continue;
        walk(rel);
      } else if (rel.endsWith('.js') || rel.endsWith('.html')) {
        out.push(rel);
      }
    }
  };
  walk('js');
  out.push('index.html');
  return out;
}

/** @returns {{actions:Set<string>, contexts:Map<string,Set<string>>, targets:Set<string>, pages:Set<string>}} */
function inventory() {
  const actions = new Set();
  /** context id → files that reference it as a destination */
  const contexts = new Map();
  const targets = new Set();
  const pages = new Set();
  const addContext = (context, file) => {
    if (!contexts.has(context)) contexts.set(context, new Set());
    contexts.get(context).add(file);
  };
  for (const file of sourceFiles()) {
    const text = readFileSync(path.join(ROOT, file), 'utf8');
    for (const match of text.matchAll(/data-action="([a-z0-9-]+)"/g)) actions.add(match[1]);
    for (const match of text.matchAll(/dataset\.action\s*=\s*'([a-z0-9-]+)'/g)) actions.add(match[1]);
    for (const match of text.matchAll(/'data-action', '([a-z0-9-]+)'/g)) actions.add(match[1]);
    for (const match of text.matchAll(/action === '([a-z0-9-]+)'/g)) actions.add(match[1]);
    for (const match of text.matchAll(/action === "([a-z0-9-]+)"/g)) actions.add(match[1]);
    for (const match of text.matchAll(/data-context="([a-z_0-9-]+)"/g)) addContext(match[1], file);
    // Button and statCard models name their destination inline. `context:` is
    // the analytics destination in every such literal; a settings-row `context`
    // names a customization scope and resolves to no screen, which the
    // resolution assertion below treats as a no-op.
    for (const match of text.matchAll(/\bcontext: '([a-z_0-9-]+)'/g)) addContext(match[1], file);
    // Home insights carry `nav: '<context-or-tab>'`.
    for (const match of text.matchAll(/\bnav: '([a-z0-9-]+)'/g)) addContext(match[1], file);
    for (const match of text.matchAll(/data-target="([a-z0-9-]+)"/g)) targets.add(match[1]);
    for (const match of text.matchAll(/data-page="([a-zA-Z0-9._-]+)"/g)) pages.add(match[1]);
  }
  for (const value of NON_TAP_VALUES) actions.delete(value);
  return { actions, contexts, targets, pages };
}

/** A token is a tab (`data-target`) or a progress context. */
function resolveToken(token, destination) {
  if (TAB_TARGETS[token]) return TAB_TARGETS[token];
  const candidate = `progress/${token}`;
  return destinationById(candidate) ? candidate : null;
}

const SOURCE = readFileSync(path.join(ROOT, 'js/analytics.js'), 'utf8');
/** Contexts the analytics render switch actually answers. */
const ANALYTICS_CONTEXTS = new Set([...SOURCE.matchAll(/\n\s*case '([a-z_0-9-]+)':/g)].map((m) => m[1]));
const PROGRESS_SECTIONS_SOURCE = readFileSync(path.join(ROOT, 'js/analytics/progress-sections.js'), 'utf8');
/** Band-header and child detail routes are real entry points. */
const SECTION_ROUTES = new Set([...PROGRESS_SECTIONS_SOURCE.matchAll(/routeId: '([a-z_0-9-]+)'/g)]
  .map((m) => m[1]).filter((id) => id !== 'null'));

test('every tap intent in shipped source is declared', () => {
  const { actions } = inventory();
  const undeclared = [...actions].filter((action) => !ACTION_INTENTS[action]).sort();
  assert.deepEqual(undeclared, [],
    `undeclared data-actions (add them to js/navigation/destinations.js): ${undeclared.join(', ')}`);
});

test('every declared action still exists in source', () => {
  const { actions } = inventory();
  const stale = Object.keys(ACTION_INTENTS).filter((action) => !actions.has(action)).sort();
  assert.deepEqual(stale, [], `declared but no longer in source: ${stale.join(', ')}`);
});

test('destination ids are unique and parents are declared', () => {
  const ids = new Set();
  for (const destination of DESTINATIONS) {
    assert.ok(!ids.has(destination.id), `duplicate destination id: ${destination.id}`);
    ids.add(destination.id);
  }
  for (const destination of DESTINATIONS) {
    if (destination.parent) {
      assert.ok(destinationById(destination.parent), `${destination.id}: unknown parent ${destination.parent}`);
    }
    assert.ok(!destination.parent || destination.parent !== destination.id, `${destination.id}: parent is itself`);
  }
});

test('module gates are real modules and owners exist', () => {
  for (const destination of DESTINATIONS) {
    if (destination.module !== null) {
      assert.ok(MODULE_GATES.includes(destination.module), `${destination.id}: unknown module ${destination.module}`);
    }
    assert.ok(existsSync(path.join(ROOT, destination.owner)), `${destination.id}: owner missing ${destination.owner}`);
  }
});

test('every analytics context is a declared destination', () => {
  const declared = new Set(DESTINATIONS
    .filter((destination) => destination.id.startsWith('progress/'))
    .map((destination) => destination.id.slice('progress/'.length)));
  assert.deepEqual([...ANALYTICS_CONTEXTS].filter((context) => !declared.has(context)), [],
    'analytics.js answers a context the registry does not declare');
  assert.deepEqual([...declared].filter((context) => !ANALYTICS_CONTEXTS.has(context)), [],
    'the registry declares a progress context the router does not answer');
});

test('every settings page has a destination and a route', () => {
  const declaredPageIds = Object.keys(SETTINGS_PAGE_DESTINATIONS);
  assert.deepEqual(declaredPageIds, SETTINGS_PAGES.map((page) => page.id));
  for (const [pageId, destinationId] of Object.entries(SETTINGS_PAGE_DESTINATIONS)) {
    assert.equal(destinationId, `settings/${pageId}`);
    const destination = destinationById(destinationId);
    assert.ok(destination, `${pageId}: destination ${destinationId} is missing`);
    const declared = SETTINGS_CATEGORIES.find((category) => category.leaves.includes(pageId));
    assert.ok(declared, `${pageId}: no V3 category owns this leaf`);
    assert.equal(destination.parent, `settings/${declared.id}`);
  }
  assert.equal(
    destinationById('profile').parent,
    `settings/${SETTINGS_CATEGORY_BY_PAGE.profile}`,
    'Profile Back targets the Athlete category',
  );
});

test('every settings category has a declared presentation destination and route', () => {
  assert.deepEqual(
    Object.keys(SETTINGS_CATEGORY_DESTINATIONS).sort(),
    SETTINGS_CATEGORIES.map((category) => category.id).sort(),
  );
  for (const category of SETTINGS_CATEGORIES) {
    const destinationId = SETTINGS_CATEGORY_DESTINATIONS[category.id];
    const destination = destinationById(destinationId);
    assert.ok(destination, `${category.id}: destination missing`);
    assert.equal(destination.parent, 'settings');
    assert.equal(destination.kind, 'screen');
    assert.equal(destination.open?.kind, 'hash');
    assert.equal(destination.open.value, `/settings/${category.route}`);
  }
});

test('every observed tab, context, page and hash resolves', () => {
  const { contexts, targets, pages } = inventory();
  for (const target of targets) {
    assert.ok(TAB_TARGETS[target], `data-target="${target}" has no declared tab`);
  }
  for (const context of contexts.keys()) {
    assert.ok(resolveToken(context, null), `context "${context}" resolves to no destination`);
  }
  for (const page of pages) {
    assert.ok(SETTINGS_PAGE_DESTINATIONS[page], `data-page="${page}" has no declared settings destination`);
  }
  for (const destination of DESTINATIONS) {
    if (destination.open && destination.open.kind === 'hash') {
      assert.match(destination.open.value || '', /^\/settings/);
    }
  }
});

test('every settings page route matches its declared hash', () => {
  for (const page of SETTINGS_PAGES) {
    const destination = destinationById(SETTINGS_PAGE_DESTINATIONS[page.id]);
    assert.ok(destination.open, `${page.id}: no route`);
    assert.equal(destination.open.value, `/settings/${page.route}`, `${page.id}: route drifted`);
  }
});

test('no destination is unreachable outside the declared orphan list', () => {
  const { contexts, targets, pages } = inventory();
  const reachable = new Set();
  for (const destination of DESTINATIONS) {
    if (destination.root || destination.reachedBy === 'flow') reachable.add(destination.id);
    if (entryActionsFor(destination.id).length) reachable.add(destination.id);
    if (destination.open && destination.open.kind === 'hash') reachable.add(destination.id);
  }
  for (const [action, kind] of Object.entries(DYNAMIC_NAVIGATE)) {
    assert.ok(kind);
    if (kind !== 'tab') continue;
    for (const target of targets) {
      const resolved = resolveAction(action, { target });
      if (resolved) reachable.add(resolved.destination);
    }
  }
  // A context counts as an entry only when a screen OTHER than the one it
  // belongs to references it. A screen linking to itself is not an entry.
  for (const [token, files] of contexts) {
    const destinationId = resolveToken(token, null);
    if (!destinationId) continue;
    const owner = destinationById(destinationId).owner;
    if ([...files].some((file) => file !== owner)) reachable.add(destinationId);
  }
  for (const route of SECTION_ROUTES) reachable.add(`progress/${route}`);
  for (const page of pages) reachable.add(SETTINGS_PAGE_DESTINATIONS[page]);

  const orphans = DESTINATIONS.map((destination) => destination.id).filter((id) => !reachable.has(id));
  assert.deepEqual(orphans.sort(), [...DECLARED_ORPHANS].sort(),
    'a new unreachable destination appeared, or a fixed one was not removed from DECLARED_ORPHANS');
});

test('an alias points at a live destination and never chains', () => {
  for (const destination of DESTINATIONS) {
    if (!destination.aliasOf) continue;
    const target = destinationById(destination.aliasOf.destination);
    assert.ok(target, `${destination.id}: alias target missing`);
    assert.equal(target.aliasOf, undefined, `${destination.id}: alias chains through ${target.id}`);
    assert.notEqual(target.id, destination.id);
  }
});

test('the orphan debt is recorded, not silently forgotten', () => {
  const declared = DESTINATIONS.filter((destination) => destination.status === 'orphan').map((d) => d.id).sort();
  assert.deepEqual(declared, [...DECLARED_ORPHANS].sort(),
    'status:"orphan" and DECLARED_ORPHANS disagree');
});

test('Share Studio observation covers both the session sheet and activity dialog', () => {
  assert.match(SHEET_ROOTS['sheet/share-studio'], /\.share-studio/);
  assert.match(SHEET_ROOTS['sheet/share-studio'], /\.actd-share-dialog/);
});
