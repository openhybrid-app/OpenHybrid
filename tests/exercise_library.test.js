// =============================================================================
// EXERCISE LIBRARY — HONEST COUNTS AND PAGING (roadmap §24 / EX0)
//
// The in-workout picker used to ask for 500 rows and print "500 exercises" as
// the size of a 5,712-entry catalogue, with no way to reach the rest. D9 in the
// tap-map taxonomy is exactly this: a list that claims to be complete.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { EXERCISES, browseExercises, countExercises, filterExercises } from '../js/exercises/catalog.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PICKER = readFileSync(path.join(ROOT, 'js/workout/exercise-picker.js'), 'utf8');

test('the catalogue is 5,718 entries: 163 core + 5,555 imported (185 reviewed)', () => {
  assert.equal(EXERCISES.length, 5718);
  assert.equal(EXERCISES.filter((item) => item.instructions.length > 0).length, 185);
});

test('a count is the filtered list, never the page size', () => {
  assert.equal(countExercises(), EXERCISES.length);
  assert.equal(countExercises({ category: 'push' }), filterExercises({ category: 'push' }).length);
  assert.equal(countExercises({ equipment: 'barbell' }), filterExercises({ equipment: 'barbell' }).length);
  assert.equal(countExercises({ muscleGroup: 'legs' }), filterExercises({ muscleGroup: 'legs' }).length);
});

test('a search count matches the rows the same search returns', () => {
  const total = countExercises({ query: 'bench' });
  assert.ok(total > 0);
  assert.equal(browseExercises({ query: 'bench' }, total).length, total);
  assert.equal(browseExercises({ query: 'bench' }, total + 10).length, total);
});

test('a page is smaller than the total, and the total survives paging', () => {
  const page = browseExercises({}, 40);
  assert.equal(page.length, 40);
  assert.ok(countExercises({}) > page.length, 'the catalogue must exceed one page');
});

test('the picker prints both numbers and offers the way forward', () => {
  assert.match(PICKER, /countExercises\(/);
  assert.match(PICKER, /of \$\{all\} exercise/);
  assert.match(PICKER, /data-action="el-show-more"/);
  assert.doesNotMatch(PICKER, /browseExercises\([^)]*,\s*500\)/);
});
