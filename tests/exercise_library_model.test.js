// =============================================================================
// EXERCISE LIBRARY MODEL (roadmap §25 / EX1)
//
// The browse screen's numbers. The important one: `countLabel` and the rows come
// from the same filter, so the figure under the search field cannot be a page
// size pretending to be a catalogue.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildLibraryModel, customExerciseNames, similarExercises, LIBRARY_PAGE_SIZE,
} from '../js/exercises/library-model.js';
import { countExercises } from '../js/exercises/catalog.js';

const STATE = { customExercises: ['Sled Drag (custom)'], exerciseStats: {} };

test('the first page is a 40-row budget, custom entries included', () => {
  const model = buildLibraryModel(STATE, {});
  assert.equal(model.total, countExercises({}));
  assert.equal(model.custom.length, 1, 'the custom exercise leads the list');
  assert.equal(model.items.length, LIBRARY_PAGE_SIZE - 1, 'custom rows take a slot on page one');
  assert.equal(model.shown, LIBRARY_PAGE_SIZE);
  assert.equal(model.all, model.total + 1, 'the custom exercise is part of the library');
  assert.equal(model.countLabel, `${LIBRARY_PAGE_SIZE} of ${model.all} exercises`);
  assert.equal(model.hasMore, true);
});

test('more than a page of custom exercises shares the same row budget', () => {
  const state = { customExercises: Array.from({ length: 43 }, (_, i) => `My custom exercise ${i + 1}`) };
  const one = buildLibraryModel(state, {});
  assert.equal(one.shown, 40);
  assert.equal(one.custom.length, 40);
  assert.equal(one.items.length, 0);
  assert.equal(one.customTotal, 43);
  assert.equal(one.all, countExercises({}) + 43);
  assert.equal(one.nextPageSize, 40);

  const two = buildLibraryModel(state, { page: 2 });
  assert.equal(two.shown, 80);
  assert.equal(two.custom.length, 43);
  assert.deepEqual(two.custom.slice(0, 40), one.custom);
  assert.equal(two.items.length, 37);
  assert.equal(two.all, one.all);
});

test('the count and the rows come from the same filter', () => {
  const filters = { muscleGroup: 'legs' };
  const model = buildLibraryModel(STATE, filters);
  assert.equal(model.total, countExercises(filters));
  assert.equal(model.items.length, Math.min(model.total, LIBRARY_PAGE_SIZE));
  assert.equal(model.custom.length, 0, 'a muscle filter cannot honestly include custom entries');
  assert.equal(model.filtered, true);
});

test('a second page reveals more of the same list without moving page one', () => {
  const one = buildLibraryModel(STATE, { page: 1 });
  const two = buildLibraryModel(STATE, { page: 2 });
  assert.equal(two.shown, 2 * LIBRARY_PAGE_SIZE);
  assert.ok(two.shown > one.shown);
  assert.deepEqual(two.items.slice(0, one.items.length), one.items);
  assert.deepEqual(two.custom, one.custom, 'custom rows stay at the top');
});

test('the last page stops claiming there is more', () => {
  const model = buildLibraryModel({ customExercises: [] }, { page: 1000, pageSize: LIBRARY_PAGE_SIZE });
  assert.equal(model.hasMore, false);
  assert.equal(model.nextPageSize, 0);
  assert.equal(model.countLabel, `${model.all} exercises`);
});

test('no match offers near misses instead of a dead end', () => {
  const model = buildLibraryModel(STATE, { query: 'benchh' });
  assert.equal(model.total, 0);
  assert.ok(model.suggestions.length > 0, 'a typo must suggest something');
  assert.ok(model.suggestions.some((item) => /bench/i.test(item.name)), 'the near miss should share the typed word');
  assert.match(model.countLabel, /^0 exercise/);
});

test('near misses know catalogue aliases, not just display names', () => {
  // "flat barbell bench" is an alias for a Bench Press entry, so a typo on the
  // alias must still offer the canonical row.
  const suggestions = similarExercises('flat barbell benchh');
  assert.ok(suggestions.length > 0);
  assert.ok(suggestions.some((item) => /bench/i.test(item.name)));
});

test('a query shorter than three letters suggests nothing', () => {
  assert.deepEqual(similarExercises('be'), []);
});

test('search finds the athlete’s own exercises as well as the catalogue', () => {
  const model = buildLibraryModel(STATE, { query: 'custom' });
  assert.equal(model.total, 0, 'no catalogue row contains the test word');
  assert.deepEqual(model.custom, ['Sled Drag (custom)']);
  assert.equal(model.all, 1);
  assert.equal(model.countLabel, '1 exercise');
  assert.deepEqual(model.suggestions, [], 'a real custom match is not a near miss');
});

test('custom search ignores the straight/typographic apostrophe difference', () => {
  const model = buildLibraryModel({ customExercises: ['Athlete’s Carry'] }, { query: 'athletes' });
  assert.deepEqual(model.custom, ['Athlete’s Carry']);
});

test('a facet filter still cannot claim a custom exercise it cannot classify', () => {
  const model = buildLibraryModel(STATE, { query: 'custom', muscleGroup: 'legs' });
  assert.equal(model.custom.length, 0, 'the custom row has no muscle data, so a muscle filter excludes it');
});

test('custom exercises are deduped and never duplicate a catalogue row', () => {
  const names = customExerciseNames({
    customExercises: ['Sled Drag', 'sled drag', 'Bench Press', '  ', 'Landmine Twist'],
  });
  assert.deepEqual(names, ['Landmine Twist', 'Sled Drag']);
});

test('a page size is clamped to a positive integer', () => {
  const model = buildLibraryModel(STATE, { pageSize: -5, page: 'nope' });
  assert.equal(model.pageSize, LIBRARY_PAGE_SIZE);
  assert.equal(model.page, 1);
  assert.equal(model.shown, LIBRARY_PAGE_SIZE);
});

test('the header counts the complete structured guides without inventing guidance', () => {
  const model = buildLibraryModel(STATE, {});
  assert.equal(model.libraryCount, 5718);
  assert.equal(model.reviewedCount, 300);
});
