import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyticsBackDestination, analyticsBackLabel } from '../js/analytics/navigation.js';

test('a Progress leaf opened from Home returns to Home', () => {
  assert.deepEqual(analyticsBackDestination('strength', 'home'), {
    action: 'switch-tab', target: 'home', label: '← Back to Home',
  });
});

test('a Progress leaf opened from the Progress hub returns to the hub', () => {
  assert.deepEqual(analyticsBackDestination('strength', 'insights'), {
    action: 'open-analytics', context: 'hub', label: '← Back to Progress',
  });
});

test('the Progress hub has no redundant back button', () => {
  assert.equal(analyticsBackDestination('hub', 'home'), null);
});

test('an entity drilldown returns to its parent analytics surface', () => {
  assert.deepEqual(analyticsBackDestination('exercise', 'insights', 'weekly-volume'), {
    action: 'open-analytics', context: 'weekly-volume', label: '← Back to Volume', preserveWeek: true,
  });
});

test('a Strength Stats metric returns to Strength Stats with a clear label', () => {
  assert.deepEqual(analyticsBackDestination('strength-metric', 'insights', 'strength_pr'), {
    action: 'open-analytics', context: 'strength_pr', label: '← Back to Strength', preserveWeek: true,
  });
});

test('a third-level drilldown restores the parent surface own return path', () => {
  assert.deepEqual(
    analyticsBackDestination('exercise', 'home', 'weekly-volume', 'strength', 'insights'),
    {
      action: 'open-analytics', context: 'weekly-volume', label: '← Back to Volume',
      preserveWeek: true, parentContext: 'strength', origin: 'insights',
    },
  );
  assert.deepEqual(
    analyticsBackDestination('exercise', 'home', 'weekly-volume', null, 'home'),
    {
      action: 'open-analytics', context: 'weekly-volume', label: '← Back to Volume',
      preserveWeek: true, origin: 'home',
    },
  );
});

// Phase 3B merged Weekly Volume and Gym Performance into one Volume destination.
// All three contexts must label their Back link identically, so a drilldown
// never claims to return somewhere that no longer exists as its own screen.
test('every volume context shares one Back label after the merge', () => {
  for (const parent of ['weekly-volume', 'strength-volume', 'gym-performance']) {
    assert.equal(
      analyticsBackDestination('exercise', 'insights', parent).label,
      '← Back to Volume',
      `parent context ${parent}`,
    );
  }
});

// Measures is a leaf of the Body band (weight/tape/photos), not a top-level
// destination of its own, so its return path follows the band's origin.
test('Measures returns to the hub — or Home when that is where it was opened from', () => {
  assert.deepEqual(analyticsBackDestination('measures', 'insights'), {
    action: 'open-analytics', context: 'hub', label: '← Back to Progress',
  });
  assert.deepEqual(analyticsBackDestination('measures', 'home'), {
    action: 'switch-tab', target: 'home', label: '← Back to Home',
  });
});

test('a child of Measures returns to Body', () => {
  assert.equal(analyticsBackDestination('measures-photo', 'insights', 'measures').label, '← Back to Body');
});

test('exercise opened from the exercise library returns to the library detail', () => {
  assert.deepEqual(analyticsBackDestination('exercise', 'train'), {
    action: 'open-exercise-detail',
    label: '← Back to Exercise',
  });
  // Parent progress context still wins when the same exercise is opened in Progress.
  assert.equal(analyticsBackDestination('exercise', 'train', 'strength').action, 'open-analytics');
  assert.equal(analyticsBackDestination('exercise', 'train', 'strength').context, 'strength');
});

test('Recovery drilldowns label Back from their actual parent destination', () => {
  const performance = analyticsBackDestination('recovery-performance', 'insights', 'recovery-metrics');
  assert.equal(performance.context, 'recovery-metrics');
  assert.equal(performance.label, '← Back to All recovery metrics');
  assert.equal(analyticsBackLabel('recovery-performance', performance, 'stale label'), performance.label);
  const metrics = analyticsBackDestination('recovery-metrics', 'insights', 'recovery');
  assert.equal(metrics.label, '← Back to Recovery');
  assert.equal(analyticsBackLabel('recovery-metrics', metrics, 'All recovery metrics'), metrics.label);
});
