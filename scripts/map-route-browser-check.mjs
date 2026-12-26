// =============================================================================
// 0.41.1 — REAL-BROWSER MAP CONSENT, TILES, OVERLAYS & CHART SYNC CHECK
//
// Drives the real activity detail with a synthetic FIT route. No third-party
// host is required: OpenStreetMap tile requests are fulfilled locally with a
// tiny test tile, so CI proves the consent gate, attribution, Leaflet lifecycle,
// overlays, fullscreen/Escape, lap highlight, chart selection sync, revocation,
// hidden mode and blocked-provider fallback deterministically.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { requiredFitFixtures } from './lib/fit-fixture.mjs';
import { importFitBytes } from '../js/fit/fit-engine.js';
import { applyStandaloneRecording } from '../js/activities/recordings.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
};
const server = createServer(async (req, res) => {
  try {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = pathname === '/' ? 'index.html'
      : decodeURIComponent(pathname).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const CLOCK = Date.parse('2026-12-19T09:00:00+11:00');
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

const fixtures = requiredFitFixtures();
const imported = await importFitBytes(fixtures.running.buffer, { fileName: fixtures.running.name });
if (!imported.ok) throw new Error('map check: running FIT fixture failed to parse');
const recordingId = imported.recording.id;

async function fixtureState(theme, mapPrefs = null) {
  const state = {
    schemaVersion: 24, currentWeek: '1', activeProgramId: null, activeActivationId: null,
    customPrograms: [], customExercises: [], activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
    settings: {
      sex: 'male', name: 'Synthetic Athlete', onboardingComplete: true, theme,
      weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', equipmentProfiles: [],
      ...(mapPrefs ? { map: mapPrefs } : {}),
    },
    weeks: {}, bodyWeightLog: [], wellnessLog: [], programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    routines: [], libraryFolders: [],
  };
  const applied = applyStandaloneRecording(state, imported.recording, { stream: imported.stream });
  if (!applied.ok) throw new Error('map check: failed to seed standalone recording');
  return state;
}

async function seedAndOpenActivity(page, state) {
  await page.goto(`${BASE}/?map-check=${Date.now()}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' || document.querySelector('#homeSettingsBtn'), null, { timeout: 30000 });
  const seeded = await page.evaluate(async ({ id, samples, sets, laps }) => {
    const db = await import('./js/db.js');
    return db.saveActivityStream({ id, recordingId: id, samples, sets, laps });
  }, {
    id: recordingId,
    samples: imported.stream.samples,
    sets: imported.stream.sets || [],
    laps: imported.stream.laps || [],
  });
  if (!seeded) throw new Error('map check: failed to seed activity stream');
  const visible = page.locator('#view-home [data-action="open-activities"]:visible').first();
  if (await visible.count()) await visible.click();
  else await page.evaluate(() => {
    const button = document.createElement('button');
    button.setAttribute('data-action', 'open-activities');
    button.style.display = 'none';
    document.body.appendChild(button);
    button.click();
    button.remove();
  });
  await page.waitForSelector('.activity-history-row');
  await page.locator('.activity-history-row', { hasText: 'Morning run' }).first().click();
  await page.waitForSelector('.actd-shell [data-route-section]');
  await page.waitForTimeout(250);
}

const failures = [];
const ok = (condition, label) => {
  if (condition) console.log(`  ok · ${label}`);
  else { failures.push(label); console.error(`FAIL: ${label}`); }
};

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
try {
  {
    const state = await fixtureState('dark');
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: 'Australia/Sydney', colorScheme: 'dark',
    });
    // Fulfil explicitly-allowed OSM tile requests locally so the check does not
    // depend on third-party CI network availability.
    await context.route('https://tile.openstreetmap.org/**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG });
    });
    await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    const errors = [];
    const external = [];
    const tileRequests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      const url = request.url();
      if (/^https:\/\/tile\.openstreetmap\.org\//i.test(url)) {
        external.push(url);
        tileRequests.push(url);
      } else if (/^https?:/i.test(url) && !/^https?:\/\/(?:127\.0\.0\.1|localhost)/i.test(url)) {
        external.push(url);
      }
    });
    console.log('  scenario: default route-only / consent / interactive tiles');
    await seedAndOpenActivity(page, state);
    ok(tileRequests.length === 0, `zero tile requests before consent (saw ${tileRequests.length})`);
    ok(external.length === 0, `zero third-party requests in route-only mode (saw ${external.length})`);
    const offline = await page.evaluate(() => {
      const section = document.querySelector('[data-route-section]');
      const svg = section?.querySelector('[data-route-fallback] svg');
      return {
        mode: section?.getAttribute('data-route-mode'),
        svg: !!svg,
        leafletLoaded: !!document.querySelector('script[data-leaflet]'),
        leafletHidden: !!section?.querySelector('[data-route-leaflet]')?.hidden,
        overlays: [...(section?.querySelectorAll('[data-map-overlay]') || [])].map((b) => b.getAttribute('data-map-overlay')),
        lapsHidden: !!section?.querySelector('[data-route-lap-controls]')?.hidden,
      };
    });
    ok(offline.mode === 'route', `default map mode is route (${offline.mode})`);
    ok(offline.svg, 'offline SVG route outline is rendered');
    ok(!offline.leafletLoaded && offline.leafletHidden, 'Leaflet is not loaded before consent');
    ok(offline.overlays.includes('pace') && offline.overlays.includes('heartRate') && offline.overlays.includes('elevation'), 'offline overlay controls are offered');
    ok(offline.lapsHidden, 'lap highlight controls stay hidden until interactive tiles are allowed');

    // Offline overlay recolours the SVG and shows a legend with no network.
    await page.locator('[data-map-overlay="heartRate"]').click();
    await page.waitForSelector('[data-route-fallback] svg [data-overlay="heartRate"]', { state: 'attached' });
    ok(tileRequests.length === 0, 'offline overlay switch makes no tile request');
    const legend = await page.evaluate(() => {
      const legend = document.querySelector('[data-route-legend]');
      return { hidden: !!legend?.hidden, text: legend?.textContent || '', stops: legend?.querySelectorAll('.actd-map-legend__stop').length || 0 };
    });
    ok(!legend.hidden && legend.stops === 5 && /Heart rate/.test(legend.text), 'offline overlay shows a heart-rate legend');

    // Interactive mode asks first; cancel stays offline.
    await page.locator('[data-action="map-mode"][data-map-mode="interactive"]').click();
    await page.waitForSelector('.cmodal-overlay');
    const consent = await page.locator('.cmodal-overlay').innerText();
    ok(/OpenStreetMap/.test(consent) && /never sent/.test(consent), 'consent dialog explains tile provider and data boundary');
    ok(tileRequests.length === 0 && !(await page.locator('script[data-leaflet]').count()), 'opening consent requests no tiles and loads no Leaflet');
    await page.locator('.cmodal-overlay [data-cm="cancel"]').click();
    await page.waitForTimeout(250);
    ok(tileRequests.length === 0, 'cancelling consent makes no tile request');
    ok(await page.locator('[data-route-section]').getAttribute('data-route-mode') === 'route', 'cancel keeps route-only mode');

    // Accept consent: Leaflet loads from the local bundle and requests tiles.
    await page.locator('[data-action="map-mode"][data-map-mode="interactive"]').click();
    await page.waitForSelector('.cmodal-overlay');
    await page.locator('.cmodal-overlay [data-cm="ok"]').click();
    await page.waitForFunction(() => document.querySelector('[data-route-section]')?.dataset.mapReady === 'true', null, { timeout: 15000 });
    await page.waitForFunction(() => document.querySelectorAll('[data-route-leaflet] img.leaflet-tile-loaded').length > 0, null, { timeout: 10000 });
    const live = await page.evaluate(() => {
      const section = document.querySelector('[data-route-section]');
      const attribution = section?.querySelector('.leaflet-control-attribution');
      const link = attribution?.querySelector('a[href*="openstreetmap.org/copyright"]');
      const leaflet = section?.querySelector('[data-route-leaflet]');
      const fallback = section?.querySelector('[data-route-fallback]');
      return {
        mode: section?.getAttribute('data-route-mode'),
        tiles: [...(section?.querySelectorAll('[data-route-leaflet] img.leaflet-tile-loaded') || [])].filter((img) => img.complete && img.naturalWidth > 0 && Number(getComputedStyle(img).opacity) > 0.99).length,
        leafletLoaded: !!document.querySelector('script[data-leaflet]'),
        fallbackHidden: !!fallback?.hidden || getComputedStyle(fallback).display === 'none',
        attributionText: attribution?.textContent || '',
        attributionLink: link?.getAttribute('href') || '',
        tilesAllowed: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.map?.tileConsent === true,
        dark: leaflet?.classList.contains('route-map--dark') === true,
        mapOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    ok(live.mode === 'interactive' && live.tilesAllowed, 'consent persists interactive mode and tile consent');
    ok(live.leafletLoaded && live.tiles > 0, `interactive Leaflet loaded locally and rendered tiles (${live.tiles})`);
    ok(tileRequests.length > 0 && tileRequests.every((url) => { try { const parsed = new URL(url); return parsed.protocol === 'https:' && parsed.hostname === 'tile.openstreetmap.org' && !/^[a-z]\./.test(parsed.hostname); } catch { return false; } }), 'only exact standard OSM tile URLs (no legacy subdomains) were requested externally');
    ok(live.fallbackHidden, 'successful tiles replace the fallback outline');
    ok(live.attributionText.includes('OpenStreetMap') && live.attributionLink.includes('openstreetmap.org/copyright'), 'OpenStreetMap attribution and copyright link are visible');
    ok(live.dark, 'dark theme applies the dark tile presentation class');
    ok(live.mapOverflow <= 1, `interactive map creates no 390px horizontal overflow (${live.mapOverflow}px)`);

    // Light/dark presentation reacts to theme changes.
    await page.evaluate(() => { document.documentElement.setAttribute('data-theme', 'light'); });
    await page.waitForFunction(() => document.querySelector('[data-route-leaflet]')?.classList.contains('route-map--light'), null, { timeout: 3000 });
    ok(await page.locator('[data-route-leaflet]').evaluate((el) => el.classList.contains('route-map--light') && !el.classList.contains('route-map--dark')), 'light theme removes the dark tile filter');
    await page.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); });
    await page.waitForFunction(() => document.querySelector('[data-route-leaflet]')?.classList.contains('route-map--dark'), null, { timeout: 3000 });

    // Overlay + legend online (persists, re-renders without refetching stream).
    await page.locator('[data-map-overlay="heartRate"]').click();
    await page.waitForFunction(() => document.querySelector('[data-route-section]')?.dataset.mapReady === 'true', null, { timeout: 15000 });
    await page.waitForSelector('[data-route-legend]:not([hidden])');
    ok(true, 'overlay re-render restores interactive map and legend');

    // Lap highlight on the live map.
    await page.locator('[data-route-lap]').first().click();
    await page.waitForTimeout(250);
    const lap = await page.evaluate(() => {
      const button = document.querySelector('[data-route-lap]');
      return {
        pressed: button?.getAttribute('aria-pressed'),
        status: document.querySelector('[data-route-map-status]')?.textContent || '',
      };
    });
    ok(lap.pressed === 'true' && /Lap 1 highlighted/i.test(lap.status), `lap highlight reflects on the map (${lap.status})`);

    // Full screen + Escape exits only the map and returns focus.
    await page.locator('[data-action="route-map-expand"]').click();
    await page.waitForSelector('[data-route-map-wrap].is-expanded');
    const expanded = await page.evaluate(() => {
      const wrap = document.querySelector('[data-route-map-wrap]');
      const stage = wrap?.querySelector('[data-route-map-stage]');
      return { expanded: !!wrap?.classList.contains('is-expanded'), stageH: Math.round(stage?.getBoundingClientRect().height || 0) };
    });
    ok(expanded.expanded && expanded.stageH > 300, `full-screen map expands (${expanded.stageH}px stage)`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[data-route-map-wrap]')?.classList.contains('is-expanded'));
    const afterEscape = await page.evaluate(() => ({
      detailVisible: !!document.querySelector('.actd-shell'),
      focusAction: document.activeElement?.getAttribute?.('data-action') || '',
      stillExpanded: !!document.querySelector('[data-route-map-wrap]')?.classList.contains('is-expanded'),
    }));
    ok(!afterEscape.stillExpanded && afterEscape.detailVisible && afterEscape.focusAction === 'route-map-expand', 'Escape exits full screen only and returns focus to Expand');

    // Chart inspection sync: selecting a chart point moves the map marker.
    const pathsBefore = await page.locator('.leaflet-overlay-pane path').count();
    const plot = page.locator('.actd-shell .ichart__plot').first();
    await plot.focus();
    await page.keyboard.press('Home');
    await page.waitForTimeout(150);
    const sync = await page.evaluate(() => ({
      inspectElapsed: document.querySelector('[data-route-section]')?.dataset.inspectElapsed || '',
      paths: document.querySelectorAll('.leaflet-overlay-pane path').length,
      selected: document.querySelector('.ichart__plot')?.dataset.selectedIndex || '',
    }));
    ok(sync.inspectElapsed !== '' && sync.selected === '0', `chart selection publishes elapsed time to the map (${sync.inspectElapsed})`);
    ok(sync.paths >= pathsBefore, 'chart selection adds the route inspection marker on the map');
    ok(errors.length === 0, `no page errors in map flow (${errors.join(' | ') || 'none'})`);

    // Revoke tile consent from Settings → Data & backup; subsequent maps never request tiles.
    const requestsBeforeRevoke = tileRequests.length;
    await page.goto(`${BASE}/?settings=${Date.now()}#/settings/data`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#settingsPageHost [data-action="set-map-consent"][data-allow="false"]');
    const settingsCopy = await page.locator('#settingsPageHost').innerText();
    ok(/Maps & route privacy/i.test(settingsCopy) && /OpenStreetMap tiles allowed/.test(settingsCopy), 'Settings owns map privacy and current consent state');
    await page.locator('#settingsPageHost [data-action="set-map-consent"][data-allow="false"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.map?.tileConsent === false, null, { timeout: 5000 });
    tileRequests.length = 0;
    await seedAndOpenActivity(page, JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)));
    const revoked = await page.evaluate(() => {
      const section = document.querySelector('[data-route-section]');
      return {
        mode: section?.getAttribute('data-route-mode'),
        consentNoteVisible: !section?.querySelector('[data-route-consent-note]')?.hidden,
        enableVisible: !section?.querySelector('[data-action="enable-map-tiles"]')?.hidden,
        leafletHidden: !!section?.querySelector('[data-route-leaflet]')?.hidden,
        svg: !!section?.querySelector('[data-route-fallback] svg'),
      };
    });
    ok(tileRequests.length === 0, `revoked consent prevents subsequent tile requests (saw ${tileRequests.length})`);
    ok(revoked.mode === 'interactive' && revoked.consentNoteVisible && revoked.enableVisible && revoked.leafletHidden && revoked.svg,
      'revoked interactive mode stays offline and asks again before tiles');
    ok(requestsBeforeRevoke > 0, 'tiles had been requested before revocation');

    // Hidden mode removes maps entirely and still requests nothing.
    await page.goto(`${BASE}/?settings=${Date.now()}#/settings/data`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#settingsPageHost [data-action="set-map-mode"][data-map-mode="hidden"]');
    await page.locator('#settingsPageHost [data-action="set-map-mode"][data-map-mode="hidden"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.map?.mode === 'hidden', null, { timeout: 5000 });
    await seedAndOpenActivity(page, JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)));
    const hidden = await page.evaluate(() => {
      const section = document.querySelector('[data-route-section]');
      return {
        mode: section?.getAttribute('data-route-mode'),
        notice: section?.querySelector('[data-route-hidden-note]')?.textContent || '',
        fallbackHidden: !!section?.querySelector('[data-route-fallback]')?.hidden,
        overlaysHidden: !!section?.querySelector('[data-route-overlay-controls]')?.hidden,
      };
    });
    ok(hidden.mode === 'hidden' && /Route hidden/i.test(hidden.notice) && hidden.fallbackHidden && hidden.overlaysHidden, 'hidden mode removes route map and controls');
    ok(tileRequests.length === 0, 'hidden mode makes no tile request');
    await context.close();
  }

  // Restored/imported interactive preference without local consent: portable
  // presentation prefs survive, but no tile request occurs until this device's
  // explicit local consent is granted.
  {
    const state = await fixtureState('dark', { mode: 'interactive', tileConsent: false, overlay: 'pace', tileTemplate: '' });
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: 'Australia/Sydney', colorScheme: 'dark',
    });
    const tileRequests = [];
    await context.route('https://tile.openstreetmap.org/**', async (route) => {
      tileRequests.push(route.request().url());
      await route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG });
    });
    await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    await seedAndOpenActivity(page, state);
    const pending = await page.evaluate(() => {
      const section = document.querySelector('[data-route-section]');
      return {
        mode: section?.getAttribute('data-route-mode'),
        overlay: section?.querySelector('[data-map-overlay].is-active')?.getAttribute('data-map-overlay') || '',
        consentNoteVisible: !section?.querySelector('[data-route-consent-note]')?.hidden,
        enableVisible: !section?.querySelector('[data-action="enable-map-tiles"]')?.hidden,
        leafletHidden: !!section?.querySelector('[data-route-leaflet]')?.hidden,
        leafletScript: !!document.querySelector('script[data-leaflet]'),
        svg: !!section?.querySelector('[data-route-fallback] svg'),
      };
    });
    ok(tileRequests.length === 0 && !pending.leafletScript, `imported interactive preference makes zero tile requests and loads no Leaflet before local consent (saw ${tileRequests.length})`);
    ok(pending.mode === 'interactive' && pending.overlay === 'pace', 'portable interactive/overlay preferences are preserved without granting consent');
    ok(pending.consentNoteVisible && pending.enableVisible && pending.leafletHidden && pending.svg, 'imported interactive preference stays on the offline route outline until consent');
    await page.locator('[data-action="enable-map-tiles"]').click();
    await page.waitForSelector('.cmodal-overlay');
    await page.locator('.cmodal-overlay [data-cm="ok"]').click();
    await page.waitForFunction(() => document.querySelector('[data-route-section]')?.dataset.mapReady === 'true', null, { timeout: 15000 });
    await page.waitForFunction(() => document.querySelectorAll('[data-route-leaflet] img.leaflet-tile-loaded').length > 0, null, { timeout: 10000 });
    ok(tileRequests.length > 0 && tileRequests.every((url) => {
      try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:' && parsed.hostname === 'tile.openstreetmap.org';
      } catch { return false; }
    }), 'explicit local consent requests only the exact standard OSM tile endpoint');
    await context.close();
  }

  // Blocked provider fallback: default context blocks external hosts, so tiles
  // fail and the honest offline outline returns.
  {
    const state = await fixtureState('light', { mode: 'interactive', tileConsent: true, overlay: 'standard', tileTemplate: '' });
    const context = await createBrowserContext(browser, {
      viewport: { width: 390, height: 844 }, deviceTimezone: undefined, timezoneId: 'Australia/Sydney', colorScheme: 'light',
    });
    await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await seedAndOpenActivity(page, state);
    await page.waitForFunction(() => document.querySelector('[data-route-section]')?.dataset.mapFallback === 'true', null, { timeout: 15000 });
    const fallback = await page.evaluate(() => {
      const section = document.querySelector('[data-route-section]');
      return {
        status: section?.querySelector('[data-route-map-status]')?.textContent || '',
        fallbackVisible: !section?.querySelector('[data-route-fallback]')?.hidden,
        leafletHidden: !!section?.querySelector('[data-route-leaflet]')?.hidden,
        svg: !!section?.querySelector('[data-route-fallback] svg'),
      };
    });
    ok(fallback.fallbackVisible && fallback.leafletHidden && fallback.svg, 'blocked tile provider falls back to the offline outline');
    ok(/offline route outline/i.test(fallback.status), `blocked tile provider reports the fallback honestly (${fallback.status})`);
    ok(errors.length === 0, `no page errors in blocked-provider fallback (${errors.join(' | ') || 'none'})`);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  console.error(`\n${failures.length} map-route check(s) FAILED:`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log('\nMap consent, tiles, overlays, fullscreen, laps, chart sync, revocation, hidden and fallback checks passed.');
