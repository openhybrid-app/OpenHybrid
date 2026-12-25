// @ts-check
// =============================================================================
// Studio 3.0 corrective pass — Home canonical layout + import sanitisation
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HOME_CARDS, HOME_SECTION_GROUPS, HOME_PINNED_CARD,
  normalizeUi, orderedCards, homeSectionGroups, moveHomeSection, setHomeSectionVisible, resetSurface,
} from '../js/ui/customize.js';
import { sanitizeImportedStateDetailed } from '../js/state/import-validate.js';
import { normalizeStudio3Prefs, defaultStudio3Prefs } from '../js/theme/tokens.studio3.js';

const DEFAULT_ORDER = HOME_CARDS.map((card) => card.id);

test('normalizeUi pins the weekly calendar first and keeps saved relative order', () => {
  const normal = normalizeUi({
    home: {
      order: ['recovery', 'strengthWeek', 'weekStrip', 'insight', 'recentActivity', 'recentPRs', 'muscleMap', 'enduranceWeek', 'hybridBalance', 'bodyweight', 'volumeGuide'],
      hidden: ['bodyweight'],
    },
    progress: { hidden: ['fasting'], order: [] },
  });
  assert.equal(normal.home.order[0], HOME_PINNED_CARD);
  assert.deepEqual(normal.home.order.slice(1, 4), ['recovery', 'strengthWeek', 'insight']);
  assert.equal(normal.home.order.length, HOME_CARDS.length);
  assert.deepEqual(normal.home.hidden, ['bodyweight']);
  assert.deepEqual(normal.progress.hidden, ['fasting']);
  // Re-normalising is idempotent.
  assert.deepEqual(normalizeUi(normal).home, normal.home);

  const legacy = normalizeUi({
    home: { order: ['weekStrip', 'strengthWeek', 'insight', 'recentActivity', 'recentPRs', 'recovery', 'muscleMap', 'enduranceWeek', 'hybridBalance', 'bodyweight', 'volumeGuide'], hidden: [] },
  });
  assert.deepEqual(legacy.home.order, DEFAULT_ORDER, 'the legacy default order upgrades to the approved reading order');
});

test('grouped Home sections share canonical order/hidden and cannot displace the pinned week', () => {
  const settings = { ui: { home: { order: ['recovery', 'weekStrip', 'insight'], hidden: [] } } };
  const groups = homeSectionGroups(settings);
  assert.equal(groups[0].id, 'week');
  assert.equal(groups[0].pinned, true);
  assert.equal(groups[0].visible, true);

  // Moving a group changes the rendered canonical order.
  moveHomeSection(settings, 'coaching', 1);
  let ordered = orderedCards('home', settings).map((card) => card.id);
  assert.equal(ordered[0], HOME_PINNED_CARD);
  assert.ok(ordered.indexOf('recovery') < ordered.indexOf('insight'));

  // Hiding each group hides every member card and is reflected in visibility.
  setHomeSectionVisible(settings, 'recent', false);
  const hidden = normalizeUi(settings.ui).home.hidden;
  assert.ok(hidden.includes('recentActivity') && hidden.includes('recentPRs'));
  assert.equal(homeSectionGroups(settings).find((group) => group.id === 'recent').visible, false);

  // The pinned week may be hidden/restored without losing its first slot.
  setHomeSectionVisible(settings, 'week', false);
  assert.ok(normalizeUi(settings.ui).home.hidden.includes('weekStrip'));
  setHomeSectionVisible(settings, 'week', true);
  assert.equal(normalizeUi(settings.ui).home.order[0], HOME_PINNED_CARD);
  assert.equal(normalizeUi(settings.ui).home.hidden.includes('weekStrip'), false);

  // Group membership covers exactly the optional grouped cards.
  const grouped = HOME_SECTION_GROUPS.flatMap((group) => [...group.cardIds]);
  assert.deepEqual(grouped, ['weekStrip', 'insight', 'recovery', 'strengthWeek', 'recentActivity', 'recentPRs']);
  ordered = orderedCards('home', settings).map((card) => card.id);
  assert.equal(ordered.length, DEFAULT_ORDER.length);
});

test('reset restores the documented Home layout and preserves Progress preferences', () => {
  const settings = {
    ui: {
      home: { order: ['recovery', 'weekStrip'], hidden: ['recentPRs'], previewDensity: 'compact' },
      progress: { hidden: ['fasting'], order: ['pulses'] },
    },
  };
  const next = resetSurface(settings, 'home');
  assert.deepEqual(next.home.order, DEFAULT_ORDER);
  assert.deepEqual(next.home.hidden, []);
  assert.equal('previewDensity' in next.home, false);
  assert.deepEqual(next.progress.hidden, ['fasting']);
});

test('backup/import sanitisation pins week and canonicalises Home without dropping unrelated ui data', () => {
  const raw = {
    schemaVersion: 23,
    settings: {
      sex: 'male',
      ui: {
        home: { order: ['recentPRs', 'recovery', 'weekStrip', 'insight', 'unknown'], hidden: ['recentActivity', 'not-a-card'] },
        progress: { hidden: ['fasting'], order: [], storyMetric: 'sets', range: '30d' },
        workout: { keep: true },
      },
      studio3: { appearance: { mode: 'dark' }, home: { sections: ['recent'], hidden: ['week'], readinessMode: 'expanded', metrics: ['volume'] }, season: { mode: 'off' } },
    },
    weeks: {},
  };
  const result = sanitizeImportedStateDetailed(raw);
  const ui = result.state.settings.ui;
  assert.equal(ui.home.order[0], HOME_PINNED_CARD);
  assert.deepEqual(ui.home.order.slice(1, 4), ['recentPRs', 'recovery', 'insight']);
  assert.ok(ui.home.hidden.includes('recentActivity'));
  assert.equal(ui.home.hidden.includes('not-a-card'), false);
  assert.equal(ui.home.order.includes('unknown'), false);
  assert.equal(ui.progress.storyMetric, 'sets');
  assert.deepEqual(ui.workout, { keep: true }, 'unrelated ui state survives sanitisation');
  const s3home = result.state.settings.studio3.home;
  assert.equal(s3home.readinessMode, 'expanded');
  assert.deepEqual(s3home.metrics, ['volume']);
  assert.equal('sections' in s3home, false);
  assert.equal('hidden' in s3home, false);
});

test('Studio 3 preferences keep only readiness mode and selected metrics for Home', () => {
  const defaults = defaultStudio3Prefs();
  assert.equal('sections' in defaults.home, false);
  assert.equal('hidden' in defaults.home, false);
  const cleaned = normalizeStudio3Prefs({
    home: { sections: ['recent'], hidden: ['week'], readinessMode: 'compact', metrics: ['volume', 'volume', 'not-a-metric'] },
  });
  assert.equal(cleaned.home.readinessMode, 'compact');
  assert.deepEqual(cleaned.home.metrics, ['volume']);
  assert.equal('sections' in cleaned.home, false);
  assert.equal('hidden' in cleaned.home, false);
});
