import test from 'node:test';
import assert from 'node:assert/strict';
import { planLinkRowHTML } from '../js/programs/plan-link-row.js';

test('plan links give the name, fit reason and decision facts without retired cover art', () => {
  const html = planLinkRowHTML({ id: 'plan', name: 'Hybrid Builder', category: 'hybrid',
    difficulty: 'intermediate', durationWeeks: 8, sessionsPerWeek: 4 }, { reason: 'Matches your goal' });
  assert.match(html, /class="rec-row"/);
  assert.match(html, /data-program-id="plan"/);
  assert.match(html, /Hybrid Builder/);
  assert.match(html, /Matches your goal/);
  assert.match(html, /8 weeks · 4×\/week · Intermediate/);
  assert.doesNotMatch(html, /prog-card|cover-gradient|linear-gradient/);
});

test('single-workout links do not pretend to be multi-week programmes', () => {
  const html = planLinkRowHTML({ id: 'wod', name: 'Circuit', tags: ['hyrox-wod'], difficulty: 'intermediate' });
  assert.match(html, /Single workout · Intermediate/);
  assert.doesNotMatch(html, /weeks|×\/week/);
});
