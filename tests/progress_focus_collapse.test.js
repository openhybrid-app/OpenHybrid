// =============================================================================
// PROGRESS FOCUS COLLAPSE — the All / Strength / Endurance filter must CHANGE
// the surface, not only its aria-pressed state.
//
// The composer computed `collapsed` and band-kit had a collapsed row, but the
// hub never rendered either: pressing "Strength" re-rendered byte-identical
// bands. These tests pin the rendered contract.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { buildProgressDashboard } from '../js/analytics/progress-dashboard.js';
import { buildProgressLanding } from '../js/analytics/progress-landing.js';
import { renderProgressHub } from '../js/analytics/views/view-progress-hub.js';

const TODAY = '2026-11-29';
const done = (w, r = 5) => ({ c: true, w: String(w), r: String(r) });

function state() {
  return {
    settings: { weightUnit: 'kg', distanceUnit: 'km', modules: { running: true, fasting: true } },
    weeks: {
      '1': {
        dates: { mon: '2026-11-23', tue: '2026-11-24' },
        lifts: { mon: { 'Bench Press': [done(100), done(105)] }, tue: { 'Back Squat': [done(140)] } },
        runs: { tue: { dist: '6.0', time: '29:00' } },
        runSessions: { tue: [{ sessionId: 'r1', dist: '6.0', time: '29:00', type: 'run', source: 'gps' }] },
      },
    },
    bodyWeightLog: [{ date: '2026-11-22', weight: 79.2 }],
  };
}

function render(focus) {
  const dashboard = buildProgressDashboard(state(), { todayISO: TODAY, focus });
  const dom = new JSDOM('<!doctype html><body><div id="hub"></div></body>');
  const container = dom.window.document.getElementById('hub');
  renderProgressHub(container, buildProgressLanding(state()), [], {
    bands: dashboard.bands,
    summary: dashboard.summary,
    rangeId: dashboard.range.id,
    focus: dashboard.focus,
    focusAvailable: dashboard.focusAvailable,
    visibleCount: dashboard.visibleCount,
    renderableCount: dashboard.renderableCount,
    hasAnyData: dashboard.hasAnyData,
    hidden: [],
  });
  return { dashboard, container };
}

test('Strength focus collapses Endurance to one honest row with its headline', () => {
  const { container } = render('strength');
  const endurance = container.querySelector('[data-band="endurance"]');
  assert.ok(endurance, 'the collapsed band is still on the page');
  assert.ok(endurance.classList.contains('pg-band--collapsed'), 'it renders as a collapsed row');
  const button = endurance.querySelector('.pg-collapsed');
  assert.ok(button, 'the row is a control');
  assert.equal(button.getAttribute('data-action'), 'expand-band');
  assert.match(button.textContent, /6\.0+ km run/, 'the headline number survives the collapse');
  assert.equal(endurance.querySelector('.pg-stack'), null, 'the chart is not rendered when collapsed');
});

test('Endurance focus collapses both strength bands', () => {
  const { container } = render('endurance');
  for (const id of ['exercises', 'muscles']) {
    const band = container.querySelector(`[data-band="${id}"]`);
    assert.ok(band?.classList.contains('pg-band--collapsed'), `${id} collapses`);
    assert.equal(band.querySelector('.pg-band__head--detail'), null, `${id} has no expanded header`);
  }
  const balance = container.querySelector('[data-band="balance"]');
  assert.equal(balance?.classList.contains('pg-band--collapsed'), false, 'Balance never collapses');
});

test('All focus renders every band expanded', () => {
  const { container } = render('all');
  assert.equal(container.querySelectorAll('.pg-band--collapsed').length, 0);
});

test('the empty lead only appears when no band has any data', () => {
  // A weigh-in-only athlete: buildProgressLanding still says "no trained dates",
  // but the Body band is real data, so the "Nothing is logged yet" lead is a lie.
  const weighInOnly = {
    settings: { weightUnit: 'kg' },
    weeks: {},
    bodyWeightLog: [{ date: '2026-11-22', weight: 79.2 }],
  };
  const dashboard = buildProgressDashboard(weighInOnly, { todayISO: TODAY });
  const dom = new JSDOM('<!doctype html><body><div id="hub"></div></body>');
  const container = dom.window.document.getElementById('hub');
  renderProgressHub(container, buildProgressLanding(weighInOnly), [], {
    bands: dashboard.bands,
    rangeId: dashboard.range.id,
    focus: dashboard.focus,
    focusAvailable: dashboard.focusAvailable,
    visibleCount: dashboard.visibleCount,
    renderableCount: dashboard.renderableCount,
    hasAnyData: dashboard.hasAnyData,
    hidden: [],
  });
  assert.doesNotMatch(container.textContent, /Nothing is logged yet/);
  assert.ok(container.querySelector('[data-band="body"]'), 'the weigh-in is shown');
});

test('a truly empty profile still gets the honest empty lead', () => {
  const empty = { settings: {}, weeks: {} };
  const dashboard = buildProgressDashboard(empty, { todayISO: TODAY });
  const dom = new JSDOM('<!doctype html><body><div id="hub"></div></body>');
  const container = dom.window.document.getElementById('hub');
  renderProgressHub(container, buildProgressLanding(empty), [], {
    bands: dashboard.bands,
    rangeId: dashboard.range.id,
    focus: dashboard.focus,
    focusAvailable: dashboard.focusAvailable,
    visibleCount: dashboard.visibleCount,
    renderableCount: dashboard.renderableCount,
    hasAnyData: dashboard.hasAnyData,
    hidden: [],
  });
  assert.match(container.textContent, /Nothing is logged yet/);
});

test('the period summary row answers "what did this add up to?" without a band', () => {
  const { container } = render('all');
  const summary = container.querySelector('.pg-summary');
  assert.ok(summary, 'the summary row renders');
  assert.equal(summary.querySelectorAll('.pg-summary__cell').length, 4);
  const volume = summary.querySelector('[data-context="strength-volume"]');
  assert.ok(volume, 'the volume cell opens the screen that owns tonnage');
  assert.match(summary.getAttribute('aria-label'), /3 sessions \(2 strength, 1 run\)/);
});

test('an empty period renders no summary row instead of a row of zeros', () => {
  const empty = { settings: {}, weeks: {} };
  const dashboard = buildProgressDashboard(empty, { todayISO: TODAY });
  const dom = new JSDOM('<!doctype html><body><div id="hub"></div></body>');
  const container = dom.window.document.getElementById('hub');
  renderProgressHub(container, buildProgressLanding(empty), [], {
    bands: dashboard.bands,
    summary: dashboard.summary,
    rangeId: dashboard.range.id,
    focus: dashboard.focus,
    focusAvailable: dashboard.focusAvailable,
    visibleCount: dashboard.visibleCount,
    renderableCount: dashboard.renderableCount,
    hasAnyData: dashboard.hasAnyData,
    hidden: [],
  });
  assert.equal(container.querySelector('.pg-summary'), null);
});
