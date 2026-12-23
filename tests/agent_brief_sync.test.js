// One authoritative agent brief. The earlier full copies drifted and were
// accidentally maintained as separate sources of truth. A tool-specific shim
// now explicitly requires the actual brief before any edits; the detailed
// engineering contracts live in one discoverable reference.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const claude = read('CLAUDE.md');
const agents = read('AGENTS.md');

const requiredReading = [
  'PRODUCT.md', 'DESIGN_SYSTEM.md', 'ARCHITECTURE.md', 'ROADMAP.md',
  'HANDOFF.md', 'ACCEPTANCE_CRITERIA.md', 'docs/IMPROVEMENT_ROADMAP.md',
  'docs/ENGINEERING_CONTRACTS.md',
];

test('tool-specific shim requires the authoritative brief, not a second copy', () => {
  assert.match(claude, /Read\s+\[`AGENTS\.md`\]\(AGENTS\.md\) before acting/);
  assert.match(claude, /Do not edit files until you have actually read it/);
  assert.match(claude, /Claude Code/);
  assert.doesNotMatch(claude, /Active goal:|## Architecture facts|## Commands/);
  assert.ok(claude.split('\n').length < 20, 'the shim must not grow into a parallel brief');
});

test('agent entrypoint explicitly routes to every mandatory document', () => {
  assert.match(agents.split('\n')[0], /agents/i);
  assert.match(agents, /Read these in order before editing/);
  for (const doc of requiredReading) {
    assert.ok(agents.includes(`](${doc})`), `the brief must link directly to ${doc}`);
    assert.ok(read(doc).trim().length > 0, `${doc} must have content`);
  }
});

test('the brief states the current active goal, release policy and no new running expansion', () => {
  assert.match(agents, /Active goal: experience-first, strength-first Studio/);
  assert.match(agents, /New running\/platform scope remains parked/);
  assert.match(agents, /public beta release\s+steps follow owner approval and the protected release process/);
  assert.doesNotMatch(agents, /Active goal:\s*Android public beta/i);
});

test('the canonical roadmap remains the delivery ledger with no parallel trackers', () => {
  assert.match(agents, /docs\/IMPROVEMENT_ROADMAP\.md/);
  assert.match(agents, /do not create parallel progress, audit, or checklist trackers/i);
  const roadmap = read('ROADMAP.md');
  assert.match(roadmap, /docs\/IMPROVEMENT_ROADMAP\.md/);
  assert.match(roadmap, /not a second\s+tracker/);
});

test('detailed implementation contracts survive consolidation', () => {
  const contracts = read('docs/ENGINEERING_CONTRACTS.md');
  for (const invariant of [
    'Program-run isolation', 'Settings navigation', 'Settings components',
    'Navigation ownership', 'Saved activity editing', 'History (formerly Activities)',
    'Routines:', 'Plan editor targets', 'Body measurements', 'Body map ownership',
    'Exercise catalogue:', 'Training reminders:',
  ]) assert.ok(contracts.includes(invariant), `the old brief's ${invariant} contract must survive`);
});

test('the pull-request template requires the agreed spec and acceptance evidence', () => {
  const template = read('.github/PULL_REQUEST_TEMPLATE.md');
  assert.match(template, /ACCEPTANCE_CRITERIA\.md/);
  assert.match(template, /DESIGN_SYSTEM\.md/);
  assert.match(template, /HANDOFF\.md/);
  assert.match(template, /npm run preflight/);
  assert.match(template, /Do not merge until every required GitHub check is green/);
});
