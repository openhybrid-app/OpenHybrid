// =============================================================================
// REVIEW → MONTH · 12-WEEK SESSIONS CHART
//
// Sessions per calendar week — never "of N planned" against a historical week.
// The exact table below the chart remains the source of truth.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consistencyChartHTML } from '../js/analytics/views/view-weekly-review.js';

const weeks = Array.from({ length: 12 }, (_, index) => ({ weekStart: `2026-09-${String(index + 1).padStart(2, '0')}`, sessions: index % 4 }));
const labels = weeks.map((_, index) => (index % 3 === 0 ? `${index + 1} Sep` : ''));

test('twelve calendar weeks render twelve bars and name the period', () => {
  const html = consistencyChartHTML({ calendarWeeks: weeks, calendarWeekLabels: labels });
  assert.equal((html.match(/wrev-bars__bar/g) || []).length, 12);
  assert.match(html, /Sessions per calendar week · last 12 weeks/);
  assert.match(html, /role="img"/);
  assert.match(html, /aria-label="Sessions per calendar week/);
});

test('sessions are counted as sessions, and an empty week is zero height', () => {
  const html = consistencyChartHTML({
    calendarWeeks: [{ sessions: 3 }, { sessions: 0 }],
    calendarWeekLabels: ['a', 'b'],
  });
  assert.match(html, /height:100\.00%/, 'the busy week is the peak');
  assert.match(html, /height:0\.00%/, 'an untrained week is an honest zero');
  assert.match(html, /3 sessions/);
});

test('fewer than two weeks renders nothing rather than a one-bar chart', () => {
  assert.equal(consistencyChartHTML({ calendarWeeks: [{ sessions: 1 }], calendarWeekLabels: ['a'] }), '');
  assert.equal(consistencyChartHTML({}), '');
});
