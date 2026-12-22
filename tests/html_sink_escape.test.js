// =============================================================================
// SHARED HTML BUILDERS — escaping (CodeQL regression guard)
//
// The eight `js/xss-through-dom` alerts that blocked EX1 were fixed at the
// sinks, not dismissed. These builders are the shared ones: a hostile value
// must render as text, and a colour must not escape its CSS property.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { statCard } from '../js/analytics/charts/chart-primitives.js';
import { renderInsightsHTML } from '../js/analytics/insights/insight-engine.js';
import { renderFastingInsightsHTML } from '../js/fasting/fasting-insights.js';

const HOSTILE = '<img src=x onerror=alert(1)>';

test('statCard escapes every text field and attribute', () => {
  const html = statCard({
    label: HOSTILE,
    value: HOSTILE,
    unit: HOSTILE,
    sub: HOSTILE,
    status: HOSTILE,
    action: 'open-analytics',
    context: HOSTILE,
    entity: HOSTILE,
    entityName: HOSTILE,
    parentContext: HOSTILE,
    metricId: HOSTILE,
  });
  assert.doesNotMatch(html, /<img/i);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('statCard keeps a hostile colour out of the style attribute', () => {
  const html = statCard({
    label: 'Weekly Volume', value: '12,000 kg',
    color: 'red;background:url(javascript:alert(1))',
  });
  assert.doesNotMatch(html, /url\(/i);
  assert.match(html, /#3b82f6/, 'an invalid colour falls back to the theme default');
});

test('insight renderers escape generated text and whitelist the priority class', () => {
  for (const html of [
    renderInsightsHTML([{ text: HOSTILE, priority: 'alert' }]),
    renderFastingInsightsHTML([{ text: HOSTILE, priority: 'alert" onmouseover="x' }]),
  ]) {
    assert.doesNotMatch(html, /<img/i);
    assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(html, /onmouseover=/i);
    assert.match(html, /an-insight--(?:alert|good|info)/);
  }
});
