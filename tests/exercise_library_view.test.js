// =============================================================================
// EXERCISE LIBRARY VIEW (roadmap §25 / EX1)
//
// The view is a string builder, so the security contract can be tested without
// a browser: a hostile custom name or search query must render as text, never
// as markup, and the custom row must say it is custom.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { emptyLibraryFilters, libraryScreenHTML } from '../js/exercises/view-library.js';

test('a hostile custom name is escaped everywhere it appears', () => {
  const html = libraryScreenHTML({
    customExercises: ['<img src=x onerror=alert(1)>'],
    exerciseStats: {},
  }, emptyLibraryFilters());
  assert.doesNotMatch(html, /<img src=x/i);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /Custom exercise/);
});

test('a hostile search query cannot break out of the input value', () => {
  const html = libraryScreenHTML({ customExercises: [] }, {
    ...emptyLibraryFilters(),
    query: '"><script>alert(1)</script>',
  });
  assert.doesNotMatch(html, /<script>/i);
  assert.match(html, /&quot;&gt;&lt;script&gt;/);
});

test('the library star and detail row use their own declared actions', () => {
  const html = libraryScreenHTML({ customExercises: [] }, emptyLibraryFilters());
  assert.match(html, /data-action="ex-lib-favourite"/);
  assert.match(html, /data-action="ex-lib-more"/);
  assert.match(html, /data-action="open-exercise-detail"/);
});

test('a pound athlete’s PR badge converts the stored kilogram maximum', () => {
  const html = libraryScreenHTML({
    customExercises: [],
    settings: { weightUnit: 'lbs' },
    exerciseStats: { barbell_bench_press: { allTimeMax: 100, derived: true } },
  }, { ...emptyLibraryFilters(), query: 'Bench Press' });
  assert.match(html, /220lbs PR/);
  assert.doesNotMatch(html, /100lbs PR/);
});

test('page one is forty rows and offers the next page by its real size', () => {
  const html = libraryScreenHTML({ customExercises: [] }, emptyLibraryFilters());
  assert.equal((html.match(/class="el-exercise-row"/g) || []).length, 40);
  assert.match(html, />\s*Show 40 more\s*</);
  assert.match(html, /40 of 5718 exercises/);
});
