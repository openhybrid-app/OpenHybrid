import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT } from '../scripts/module-graph.mjs';
import { computeRequiredAssets } from '../scripts/gen-precache.mjs';
import { exerciseDetailHtml } from '../js/exercises/detail.js';
import { buildExerciseCard } from '../js/templates.js';

test('the retired photographic animation bundle cannot ship or enter the precache', () => {
  assert.equal(existsSync(resolve(ROOT, 'assets/exercises')), false);
  assert.equal(existsSync(resolve(ROOT, 'js/exercises/media.js')), false);
  assert.ok(!computeRequiredAssets().some(asset => asset.startsWith('./assets/exercises/')));
});

test('reviewed instructions and safety remain accessible without the old visual demo', () => {
  const guide = exerciseDetailHtml('Barbell Bench Press');
  assert.match(guide, /Exercise technique/);
  assert.match(guide, /How to perform it/);
  assert.match(guide, /Safety/);
  assert.doesNotMatch(guide, /<img\b|<video\b|exercise-media/);
});

test('the workout logger keeps a quiet written technique action after the set table', () => {
  const args = { displaySafeName: 'Barbell Bench Press', safeLiftName: 'Barbell Bench Press',
    diagnostic: { isStalled: false }, blueprintLabel: '4 × 5', setsMarkup: '<div class="test-set">Set</div>', focus: null };
  const card = buildExerciseCard({ ...args, hasTechnique: true });
  assert.match(card, /class="cockpit-technique-link" data-action="el-info"/);
  assert.match(card, /Technique &amp; safety/);
  assert.ok(card.indexOf('test-set') < card.indexOf('cockpit-technique-link'));
  assert.doesNotMatch(card, /exercise-media|cockpit-focus__media/);
  assert.doesNotMatch(buildExerciseCard(args), /cockpit-technique-link/);
});
