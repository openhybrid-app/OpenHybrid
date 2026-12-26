// =============================================================================
// MAP CONSENT, ROUTE MODEL AND OFFLINE FALLBACK (0.41.1)
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { requiredFitFixtures } from '../scripts/lib/fit-fixture.mjs';
import { importFitBytes } from '../js/fit/fit-engine.js';
import { applyStandaloneRecording } from '../js/activities/recordings.js';
import { buildActivityHistory } from '../js/activities/model.js';
import { buildActivityDetailModel, renderActivityDetailHTML } from '../js/activities/activity-detail.js';
import {
  DEFAULT_MAP_PREFS, MAP_PROVIDER_INFO, TILE_CONSENT_EXPLANATION, canRequestMapTiles,
  normalizeMapPrefs, readMapPrefs, safeTileTemplate, tileProviderFor, writeMapPrefs,
} from '../js/map/map-preferences.js';
import {
  buildActivityRouteModel, buildRouteModel, formatOverlayValue, routeOutlineSVG,
  routeOverlayColor, routeOverlayScale,
} from '../js/map/route-model.js';
import { mountRouteMaps, destroyRouteMaps } from '../js/map/route-map.js';

const fx = requiredFitFixtures();

function installDom(html) {
  const dom = new JSDOM(html, { url: 'https://openhybrid.test/' });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.Element = dom.window.Element;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.CustomEvent = dom.window.CustomEvent;
  globalThis.Event = dom.window.Event;
  globalThis.MouseEvent = dom.window.MouseEvent;
  globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
  globalThis.requestAnimationFrame = (fn) => { fn(); return 1; };
  dom.window.scrollTo = () => {};
  return dom;
}

function cleanDom() {
  destroyRouteMaps();
  delete globalThis.window;
  delete globalThis.document;
  delete globalThis.Element;
  delete globalThis.HTMLElement;
  delete globalThis.CustomEvent;
  delete globalThis.Event;
  delete globalThis.MouseEvent;
  delete globalThis.getComputedStyle;
  delete globalThis.requestAnimationFrame;
}

test('map defaults are offline route-only and tile requests need explicit interactive consent', () => {
  assert.deepEqual({ ...DEFAULT_MAP_PREFS }, { mode: 'route', tileConsent: false, overlay: 'standard', tileTemplate: '' });
  assert.equal(canRequestMapTiles(DEFAULT_MAP_PREFS), false);
  assert.equal(canRequestMapTiles({ mode: 'interactive', tileConsent: false }), false);
  assert.equal(canRequestMapTiles({ mode: 'route', tileConsent: true }), false);
  assert.equal(canRequestMapTiles({ mode: 'hidden', tileConsent: true }), false);
  assert.equal(canRequestMapTiles({ mode: 'interactive', tileConsent: true }), true);
  // A hostile restored template cannot inject a remote host.
  assert.equal(safeTileTemplate('https://evil.example/{z}/{x}/{y}.png'), '');
  assert.equal(safeTileTemplate('//evil.example/{z}/{x}/{y}.png'), '');
  assert.equal(safeTileTemplate('./tiles/{z}/{x}/{y}.png'), './tiles/{z}/{x}/{y}.png');
  assert.equal(normalizeMapPrefs({ mode: 'nope', overlay: 'nope', tileConsent: 'yes' }).mode, 'route');
  assert.equal(normalizeMapPrefs({ mode: 'interactive', tileConsent: true, overlay: 'pace' }).overlay, 'pace');
  const state = {};
  assert.equal(readMapPrefs(state).mode, 'route');
  const next = writeMapPrefs(state, { mode: 'interactive', tileConsent: true });
  assert.equal(next.mode, 'interactive');
  assert.equal(state.settings.map.tileConsent, true);
  assert.equal(tileProviderFor(next).url, MAP_PROVIDER_INFO.url);
  assert.match(TILE_CONSENT_EXPLANATION.message, /OpenStreetMap/);
  assert.match(TILE_CONSENT_EXPLANATION.message, /never sent/);
});

test('route model keeps genuine points, breaks pauses/missing fixes/jumps and never invents connections', () => {
  const start = 1_700_000_000_000;
  const samples = [
    { timestamp: start, lat: -33.8600, lng: 151.2000, hr: 140, altitudeM: 20, speedMps: 3.1 },
    { timestamp: start + 10_000, lat: -33.8590, lng: 151.2000, hr: 150, altitudeM: 22, speedMps: 3.2 },
    // Missing GPS fix: must be reported as a gap, not interpolated.
    { timestamp: start + 20_000, lat: null, lng: null, hr: 155 },
    { timestamp: start + 30_000, lat: -33.8580, lng: 151.2000, hr: 160, altitudeM: 26, speedMps: 3.3 },
    // Paused between samples.
    { timestamp: start + 40_000, lat: -33.8570, lng: 151.2000, hr: 120, altitudeM: 27, speedMps: 3.4 },
    // Teleport outlier (>20 m/s for a run): dropped.
    { timestamp: start + 50_000, lat: -33.7000, lng: 151.2000, hr: 170 },
    { timestamp: start + 60_000, lat: -33.8560, lng: 151.2000, hr: 162, altitudeM: 30, speedMps: 3.5 },
    { timestamp: start + 70_000, lat: -33.8550, lng: 151.2000, hr: 165, altitudeM: 32, speedMps: 3.6 },
    { timestamp: start + 80_000, lat: -33.8540, lng: 151.2000, hr: 166, altitudeM: 35, speedMps: 3.7 },
  ];
  const model = buildRouteModel({
    samples, startTs: start, activityType: 'running', unit: 'km',
    pauses: [{ startTs: start + 45_000, endTs: start + 55_000 }],
  });
  assert.equal(model.hasRoute, true);
  assert.equal(model.pointCount, 7);
  assert.equal(model.skippedPointCount, 2);
  assert.ok(model.gapBreaks >= 2, 'each missing/outlier break is recorded');
  assert.ok(model.segments.length >= 3, 'segments never bridge missing fixes, pauses or outliers');
  assert.ok(model.distanceM > 0);
  assert.equal(model.points[0].cumulativeM, 0);
  assert.ok(model.points[1].cumulativeM > 0);
  // Pauses reset cumulative distance for the next segment (no jump added).
  const afterPause = model.points.find((point) => point.timestamp === start + 60_000);
  assert.equal(afterPause.distanceM, 0);
  // Overlay scales exist for genuine fields only and format honestly.
  assert.deepEqual(model.overlays, ['standard', 'pace', 'heartRate', 'elevation']);
  const hrScale = routeOverlayScale(model, 'heartRate');
  assert.ok(hrScale.domain && hrScale.stops.length === 5);
  assert.equal(routeOverlayColor(hrScale, hrScale.domain[0]), 'var(--data-1)');
  assert.equal(routeOverlayColor(hrScale, hrScale.domain[1]), 'var(--data-5)');
  assert.equal(formatOverlayValue('pace', 300, 'km'), '5:00/km');
  assert.equal(formatOverlayValue('heartRate', 140.4), '140 bpm');
  const plain = routeOutlineSVG(model);
  assert.match(plain, /aria-label="Recorded route outline"/);
  const overlay = routeOutlineSVG(model, { overlay: 'heartRate' });
  assert.match(overlay, /aria-label="Recorded route coloured by Heart rate"/);
  assert.match(overlay, /data-overlay="heartRate"/);
  // Single point is shown as a marker, not a fabricated line.
  const single = buildRouteModel({ samples: [samples[0]], startTs: start, activityType: 'running' });
  assert.equal(single.shortRoute, true);
  assert.equal(single.hasLine, false);
});

test('route coordinates remain available when samples lack GPS fields', () => {
  const model = buildActivityRouteModel({
    samples: [{ timestamp: 1000 }, { timestamp: 2000 }],
    routeCoordinates: [[-33.86, 151.2], [-33.859, 151.2]],
    laps: [], pauses: [], unit: 'km', activityType: 'running', startTs: 1000,
  });
  assert.equal(model.pointCount, 2);
  assert.equal(model.hasLine, true);
  assert.equal(model.skippedPointCount, 0);
});

function stateWithMap(map) {
  return {
    settings: { weightUnit: 'kg', distanceUnit: 'km', map },
    weeks: {}, activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
  };
}

test('activity route markup defaults to offline SVG, shows consent explanation and keeps controls usable offline', async () => {
  const result = await importFitBytes(fx.running.buffer, { fileName: fx.running.name });
  assert.equal(result.ok, true);
  const state = stateWithMap({ mode: 'route', tileConsent: false });
  applyStandaloneRecording(state, result.recording, { stream: result.stream });
  const activity = buildActivityHistory(state)[0];
  const recording = state.activityRecordings[result.recording.id];
  const model = buildActivityDetailModel(state, activity, recording, result.stream);
  const html = renderActivityDetailHTML(model);
  assert.match(html, /data-route-mode="route"/);
  assert.match(html, /Recorded route outline/);
  assert.match(html, /data-route-leaflet hidden/);
  assert.match(html, /Route shapes are excluded from shared images/);
  assert.equal(html.includes('thumbs.example'), false);
  // Offline route-only still offers overlay colouring + legend, no tile consent prompt.
  assert.match(html, /data-route-overlay-controls role="group" aria-label="Route colouring">/);
  assert.match(html, /Heart rate/);
  assert.match(html, /data-route-consent-note hidden/);
  // Selecting an overlay in route mode recolours the offline SVG and legend.
  const hrModel = buildActivityDetailModel(stateWithMap({ mode: 'route', tileConsent: false, overlay: 'heartRate' }), activity, recording, result.stream);
  const hrHtml = renderActivityDetailHTML(hrModel);
  assert.match(hrHtml, /aria-label="Recorded route coloured by Heart rate"/);
  assert.match(hrHtml, /actd-map-legend__head/);
  assert.match(hrHtml, /data-route-legend>/);
  // Interactive without consent never loads Leaflet and explains the opt-in.
  const pending = buildActivityDetailModel(stateWithMap({ mode: 'interactive', tileConsent: false }), activity, recording, result.stream);
  const pendingHtml = renderActivityDetailHTML(pending);
  assert.match(pendingHtml, /data-route-consent-note>Route only is active/);
  assert.match(pendingHtml, /data-action="enable-map-tiles">Enable map tiles/);
  assert.match(pendingHtml, /data-route-leaflet hidden/);
});

test('mounting default route maps makes zero leaflet/tile requests, and offline overlay/mode controls persist', async () => {
  const result = await importFitBytes(fx.running.buffer, { fileName: fx.running.name });
  assert.equal(result.ok, true);
  const state = stateWithMap({ mode: 'route', tileConsent: false, overlay: 'standard', tileTemplate: '' });
  applyStandaloneRecording(state, result.recording, { stream: result.stream });
  const activity = buildActivityHistory(state)[0];
  const recording = state.activityRecordings[result.recording.id];
  const model = buildActivityDetailModel(state, activity, recording, result.stream);
  const routeMap = model.routeMap;
  const html = renderActivityDetailHTML(model);
  const sectionHtml = html.match(/<section[^>]*data-route-section[\s\S]*?<\/section>/)?.[0] || '';
  assert.ok(sectionHtml.includes('data-route-section'));
  installDom(`<!doctype html><html><body>${sectionHtml}</body></html>`);
  try {
    const state = { settings: { map: { mode: 'route', tileConsent: false, overlay: 'standard', tileTemplate: '' } } };
    let saves = 0;
    let rerenders = 0;
    mountRouteMaps(document.body, {
      getState: () => state,
      saveState: async () => { saves += 1; return true; },
      rerender: () => { rerenders += 1; },
      model: routeMap,
    });
    assert.equal(document.querySelector('script[data-leaflet]'), null, 'route mode never loads Leaflet');
    assert.equal(document.querySelector('link[data-leaflet]'), null, 'route mode never loads Leaflet CSS');
    // Selecting an overlay offline persists and asks for a repaint.
    const hrButton = document.querySelector('[data-map-overlay="heartRate"]');
    assert.ok(hrButton);
    hrButton.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(state.settings.map.overlay, 'heartRate');
    assert.equal(saves, 1);
    assert.equal(rerenders, 1);
    // Switching to hidden mode without tiles also persists without loading Leaflet.
    const hidden = document.querySelector('[data-map-mode="hidden"]');
    hidden.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(state.settings.map.mode, 'hidden');
    assert.equal(document.querySelector('script[data-leaflet]'), null);
  } finally {
    cleanDom();
  }
});

test('choosing interactive mode without consent opens the explanation and makes no network request on cancel', async () => {
  const samples = [
    { timestamp: 1000, lat: -33.8600, lng: 151.2000, hr: 140 },
    { timestamp: 11000, lat: -33.8590, lng: 151.2000, hr: 150 },
  ];
  const routeMap = buildRouteModel({ samples, startTs: 1000, activityType: 'running', unit: 'km' });
  const sectionHtml = `<section data-route-section data-route-mode="route">
    <button type="button" data-action="map-mode" data-map-mode="interactive" aria-pressed="false">Interactive map</button>
    <div data-route-leaflet hidden></div><div data-route-fallback></div>
    <div data-route-map-tools hidden><button data-action="enable-map-tiles" hidden>Enable</button></div>
    <p data-route-consent-note hidden></p><div data-route-legend hidden></div>
    <p data-route-map-status hidden></p></section>`;
  installDom(`<!doctype html><html><body>${sectionHtml}</body></html>`);
  try {
    const state = { settings: { map: { mode: 'route', tileConsent: false, overlay: 'standard', tileTemplate: '' } } };
    let rerenders = 0;
    mountRouteMaps(document.body, {
      getState: () => state,
      saveState: async () => true,
      rerender: () => { rerenders += 1; },
      model: routeMap,
    });
    document.querySelector('[data-map-mode="interactive"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const modal = document.querySelector('.cmodal-overlay');
    assert.ok(modal, 'consent dialog is shown before any tile load');
    assert.match(modal.textContent, /OpenStreetMap/);
    assert.equal(state.settings.map.mode, 'route', 'mode stays route until consent');
    assert.equal(document.querySelector('script[data-leaflet]'), null);
    modal.querySelector('[data-cm="cancel"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 260));
    assert.equal(state.settings.map.mode, 'route');
    assert.equal(state.settings.map.tileConsent, false);
    assert.equal(rerenders, 0);
    assert.equal(document.querySelector('script[data-leaflet]'), null, 'cancel never loads Leaflet or tiles');
  } finally {
    cleanDom();
  }
});
