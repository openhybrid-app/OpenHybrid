// =============================================================================
// TI4 — the lighter-week preview presenter
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { lighterWeekHTML } from '../js/analytics/views/view-lighter-week.js';

const lift = (name, baseline, recent, hard = 2, rated = 3) => ({
  exercise: name,
  baseline,
  recent,
  hard,
  rated,
  latestActivityId: `activity-${name}`,
});

const preview = {
  week: 6,
  planName: 'Synthetic Build',
  evidence: [
    lift('Barbell Bench Press', 100, 95),
    lift('Back Squat', 140, 130),
    lift('Barbell Overhead Press', 60, 57),
    lift('Barbell Row', 80, 75),
  ],
  rows: [
    { dayKey: 'mon', dayTitle: 'Upper', lift: 'Barbell Bench Press', before: 4, after: 2, changed: true },
    { dayKey: 'mon', dayTitle: 'Upper', lift: 'Barbell Row', before: 3, after: 2, changed: true },
    { dayKey: 'tue', dayTitle: 'Lower', lift: 'Back Squat', before: 4, after: 2, changed: true },
  ],
};

test('the sheet shows exact evidence, programme-order rows and a folded remainder', () => {
  const html = lighterWeekHTML(preview, { unit: 'kg' });
  assert.match(html, /Week 6 · Synthetic Build/);
  assert.match(html, /Recent workouts/);
  assert.match(html, /100 kg → 95 kg estimated 1RM · 2 of 3 rated sets within 1 rep of failure/);
  assert.match(html, /Back Squat · <strong>4 → 2 sets<\/strong>/);
  assert.match(html, /Upper/);
  assert.match(html, /Lower/);
  assert.match(html, /This changes planned sets for one week\./);
  assert.match(html, /Reps, load targets and runs stay as planned\./);
  assert.match(html, /Show all 4 lifts/);
  assert.equal((html.match(/class="lw-evidence"/g) || []).length, 4, 'three visible rows plus one folded row');
  const folded = html.slice(html.indexOf('<details'));
  assert.match(folded, /Barbell Row/);
  assert.doesNotMatch(html.slice(0, html.indexOf('<details')), /Barbell Row/);
});

test('the sheet converts canonical kilograms to the display unit and escapes text', () => {
  const html = lighterWeekHTML({ ...preview, planName: '<Plan & "co">' }, { unit: 'lbs' });
  assert.match(html, /220\.5 lbs → 209\.4 lbs/);
  assert.match(html, /&lt;Plan &amp; &quot;co&quot;&gt;/);
  assert.doesNotMatch(html, /<Plan/);
});

test('unchanged exercises show one count and no arrow', () => {
  const html = lighterWeekHTML({
    ...preview,
    rows: [{ dayKey: 'mon', dayTitle: 'Upper', lift: 'Barbell Bench Press', before: 2, after: 2, changed: false }],
  });
  assert.match(html, /Barbell Bench Press · <strong>2 sets<\/strong>/);
  assert.doesNotMatch(html, /2 → 2/);
});
