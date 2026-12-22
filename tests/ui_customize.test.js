// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HOME_CARDS,
  PROGRESS_CARDS,
  cardsFor,
  normalizeUi,
  isCardVisible,
  setCardVisible,
  resetSurface,
  homePreviewDensity,
  setHomePreviewDensity,
} from '../js/ui/customize.js';

test('defaults show every optional Home and Progress card', () => {
  const settings = {};
  for (const card of [...HOME_CARDS, ...PROGRESS_CARDS]) {
    assert.equal(isCardVisible(settings, HOME_CARDS.includes(card) ? 'home' : 'progress', card.id), true);
  }
  assert.deepEqual(normalizeUi(null), {
    home: { hidden: [], order: HOME_CARDS.map((card) => card.id) },
    progress: { hidden: [], order: PROGRESS_CARDS.map((card) => card.id) },
  });
});

test('hiding and showing a card persists the id without duplicates', () => {
  const settings = {};
  setCardVisible(settings, 'home', 'bodyweight', false);
  setCardVisible(settings, 'home', 'bodyweight', false);
  assert.deepEqual(settings.ui.home.hidden, ['bodyweight']);
  assert.equal(isCardVisible(settings, 'home', 'bodyweight'), false);

  setCardVisible(settings, 'home', 'bodyweight', true);
  assert.deepEqual(settings.ui.home.hidden, []);
  assert.deepEqual(settings.ui.home.order, HOME_CARDS.map((card) => card.id));
  assert.equal(isCardVisible(settings, 'home', 'bodyweight'), true);
});

test('unknown and pinned-only ids are ignored', () => {
  const settings = { ui: { home: { hidden: ['today', 'navigation', 'nope', 'insight'] }, progress: { hidden: ['hybrid-score'] } } };
  assert.deepEqual(normalizeUi(settings.ui), {
    home: { hidden: ['insight'], order: HOME_CARDS.map((card) => card.id) },
    progress: { hidden: [], order: PROGRESS_CARDS.map((card) => card.id) },
  });
  setCardVisible(settings, 'home', 'today', false);
  assert.equal(isCardVisible(settings, 'home', 'today'), true);
});

test('reset restores one surface and leaves the other alone', () => {
  const settings = {};
  setCardVisible(settings, 'home', 'weekStrip', false);
  setCardVisible(settings, 'progress', 'endurance', false);
  resetSurface(settings, 'home');
  assert.deepEqual(settings.ui.home.hidden, []);
  assert.deepEqual(settings.ui.progress.hidden, ['endurance']);
  assert.equal(cardsFor('home').length, HOME_CARDS.length);
});

test('home preview density resolves to Standard when absent or invalid', () => {
  assert.equal(homePreviewDensity({}), 'standard');
  assert.equal(homePreviewDensity({ ui: {} }), 'standard');
  assert.equal(homePreviewDensity({ ui: { home: {} } }), 'standard');
  assert.equal(homePreviewDensity({ ui: { home: { previewDensity: 'compact' } } }), 'compact');
  assert.equal(homePreviewDensity({ ui: { home: { previewDensity: 'bogus' } } }), 'standard');
});

test('normalizeUi carries only a valid explicit density and drops the rest', () => {
  const defaultOrder = HOME_CARDS.map((card) => card.id);
  assert.deepEqual(normalizeUi({ home: { hidden: [], previewDensity: 'compact' } }).home,
    { hidden: [], order: defaultOrder, previewDensity: 'compact' });
  assert.deepEqual(normalizeUi({ home: { hidden: [], previewDensity: 'standard' } }).home,
    { hidden: [], order: defaultOrder, previewDensity: 'standard' });
  // Absent and invalid values stay absent so a legacy record never gains a
  // stored Standard that would block a later Merge from filling it.
  assert.deepEqual(normalizeUi({ home: { hidden: [], previewDensity: 'xl' } }).home, { hidden: [], order: defaultOrder });
  assert.deepEqual(normalizeUi({ home: { hidden: [] } }).home, { hidden: [], order: defaultOrder });
});

test('choosing a density persists it and reset clears it back to Standard', () => {
  const progress = { hidden: ['endurance'], order: ['bodyweight'], other: true };
  const settings = { ui: { home: { hidden: ['weekStrip'], other: true }, progress, sibling: 'keep' } };
  setHomePreviewDensity(settings, 'compact');
  assert.equal(homePreviewDensity(settings), 'compact');
  assert.equal(settings.ui.home.previewDensity, 'compact');
  setHomePreviewDensity(settings, 'standard');
  assert.equal(homePreviewDensity(settings), 'standard');
  assert.equal(settings.ui.home.previewDensity, 'standard');
  resetSurface(settings, 'home');
  assert.equal(homePreviewDensity(settings), 'standard');
  assert.deepEqual(settings.ui.home, { hidden: [], order: HOME_CARDS.map((card) => card.id), other: true });
  assert.equal(settings.ui.progress, progress);
  assert.equal(settings.ui.sibling, 'keep');
  setHomePreviewDensity(settings, 'invalid');
  assert.equal('previewDensity' in settings.ui.home, false);
});
