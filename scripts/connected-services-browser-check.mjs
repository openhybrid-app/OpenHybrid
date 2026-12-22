// =============================================================================
// CONNECTED SERVICES + PROVIDER DETAILS + ACTIVITY MATCHING + DIAGNOSTICS
//
// Redesigned 2026-12-16: verifies the concise Connected services entry page,
// dedicated Garmin Connect / Health Connect / Activity matching / diagnostics
// pages, preserved native actions (sync, field switches, source priority,
// sanitized export) and the responsive matrix (360/390/412 + 320 @200%).
// Fake native bridges only; no live Garmin account or device.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, readFile as readDownload } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { settingsCategoryForPage } from '../js/settings/categories.js';
import { buildUxFixture, TODAY } from './lib/ux-redesign-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.fit': 'application/octet-stream' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ headless: true, executablePath });
const failures = [];
const ok = (condition, label) => { if (condition) console.log(`  ok · ${label}`); else { failures.push(label); console.error(`FAIL: ${label}`); } };
const backToHome = async (page) => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (await page.locator('#settingsPageHost .s-home').count()) return;
    const back = page.locator('#settingsPageHost [data-action="back-to-settings"]').first();
    if (!(await back.count())) break;
    await back.click();
    await page.waitForTimeout(180);
  }
  await page.waitForSelector('#settingsPageHost .s-home');
};
const openPage = async (page, id) => {
  if (!(await page.locator('#settingsPageHost .s-home').count())) await backToHome(page);
  const category = settingsCategoryForPage(id);
  const direct = category.leaves.length === 1 && category.leaves[0] !== 'profile';
  if (!direct) {
    await page.click(`#settingsPageHost [data-action="open-settings-category"][data-context="${category.id}"]`);
    await page.waitForSelector('#settingsPageHost .s-page');
  }
  await page.click(`#settingsPageHost [data-action="open-settings-page"][data-context="${id}"]`);
  await page.waitForSelector('#settingsPageHost .s-page');
  await page.waitForTimeout(220);
};
const openRow = async (page, context) => {
  await page.click(`#settingsPageHost [data-action="open-settings-page"][data-context="${context}"]`);
  await page.waitForSelector('#settingsPageHost .s-page');
  await page.waitForTimeout(220);
};
const back = async (page) => {
  await page.click('#settingsPageHost .s-back');
  await page.waitForSelector('#settingsPageHost .s-page');
  await page.waitForTimeout(200);
};

try {
  const state = buildUxFixture('conflict', { theme: 'dark' });
  const fixtureActivities = Object.values(state.garmin?.activities || {}).map((item) => ({
    activityId: item.id,
    activityName: item.title || 'Garmin activity',
    activityType: { typeKey: item.activityType || item.activityTypeKey || 'running' },
    startTimeGMT: item.startTs ? new Date(Number(item.startTs)).toISOString() : new Date(Date.parse(`${TODAY}T07:00:00+11:00`)).toISOString(),
    duration: Number(item.durationSec) || 600,
    distance: Number(item.distanceM) || 0,
  }));
  const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: 'Australia/Sydney', acceptDownloads: true });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), ['hybrid_engine_v2_state', JSON.stringify(state)]);
  await context.addInitScript((activities) => { window.__garminFixtureActivities = activities; }, fixtureActivities);
  await context.addInitScript(pinClock, Date.parse(`${TODAY}T09:00:00+11:00`));
  await context.addInitScript(() => { window.showSaveFilePicker = undefined; });
  await context.addInitScript(() => {
    window.__gmCB = {};
    window.HybridGarminBridge = {
      getAvailabilityStatus: () => 'AVAILABLE',
      getStatus: (id) => window.__gmCB[id](JSON.stringify({ ok: true, configured: true, tokenCached: true, keyExpiresAt: null })),
      saveApiKey: (_key, id) => window.__gmCB[id](JSON.stringify({ ok: true, configured: true, connected: true, keyExpiresAt: null })),
      clearCredentials: (id) => window.__gmCB[id](JSON.stringify({ ok: true })),
      downloadActivity: (id, cb) => window.__gmCB[cb](JSON.stringify({ ok: false, code: 'not-found' })),
      sync: (requestJson, id) => {
        const request = JSON.parse(requestJson);
        const results = [];
        if (request.health) {
          results.push({
            endpoint: 'dailySummaries', status: 200,
            body: JSON.stringify({ userSummaries: [{ calendarDate: request.endDate, totalSteps: 10555, restingHeartRate: 47, activeKilocalories: 720, moderateIntensityMinutes: 15, vigorousIntensityMinutes: 10 }] }),
          });
        }
        if (request.activities) {
          results.push({ endpoint: 'activities', status: 200, body: JSON.stringify(window.__garminFixtureActivities || []) });
        }
        window.__gmCB[id](JSON.stringify({ ok: true, keyExpiresAt: null, results }));
      },
    };
    window.__hcCB = {};
    window.HybridHealthBridge = {
      getAvailabilityStatus: () => 'AVAILABLE',
      getLastBackgroundSync: (id) => window.__hcCB[id](JSON.stringify({ ok: true, syncedAt: `${'2026-12-16'}T08:00:00Z`, grantedFields: ['steps', 'restingHR'], fieldCount: 2 })),
      requestPermissions: (_fields, id) => window.__hcCB[id](JSON.stringify({ granted: ['steps', 'restingHR', 'hrv', 'sleep'], denied: [] })),
      readHealthDataByDay: (_start, _end, fieldsJson, id) => {
        const fields = JSON.parse(fieldsJson);
        window.__hcCB[id](JSON.stringify({
          granted: fields,
          days: [{ date: TODAY, steps: 10555, restingHeartRate: 48, hrvRmssd: 63, sleepSessions: [{ durationMs: 7.4 * 3600000, source: 'com.garmin.android.apps.connectmobile' }], sources: { steps: ['com.garmin.android.apps.connectmobile'], restingHR: ['com.garmin.android.apps.connectmobile'], hrv: ['com.garmin.android.apps.connectmobile'], sleep: ['com.garmin.android.apps.connectmobile'] } }],
          errors: [],
        }));
      },
    };
  });
  const errors = [];
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekStrip');
  await page.click('#homeSettingsBtn');
  await page.waitForSelector('#settingsOverlay.active');
  await openPage(page, 'connections.integrations');

  const primary = await page.evaluate(() => ({
    title: document.querySelector('#settingsPageHost [data-page-title]')?.textContent?.trim(),
    rows: [...document.querySelectorAll('#settingsPageHost .s-row')].map((row) => row.textContent.replace(/\s+/g, ' ').trim()).join(' | '),
    contexts: [...document.querySelectorAll('#settingsPageHost [data-action="open-settings-page"]')].map((el) => el.getAttribute('data-context')),
    fits: document.querySelectorAll('#settingsPageHost [data-action="import-fit-files"]').length,
    imported: document.querySelectorAll('#settingsPageHost [data-action="open-activities"]').length,
    hcFields: document.querySelectorAll('#settingsPageHost [data-hc-field]').length,
    height: Math.round(document.querySelector('#settingsPageHost .s-page')?.getBoundingClientRect().height || 0),
    garminRaw: JSON.stringify(JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').garmin || {}),
  }));
  ok(primary.title === 'Connected services', `Connected services opens (${primary.title})`);
  ok(['connections.garmin', 'connections.health-connect', 'connections.matching', 'connections.diagnostics'].every((id) => primary.contexts.includes(id)), 'primary page lists Garmin, Health Connect, Activity matching and Data sources destinations');
  ok(primary.rows.includes('Garmin Connect') && primary.rows.includes('Connected'), 'Garmin row communicates provider and connection state');
  ok(primary.rows.includes('Health Connect'), 'Health Connect row communicates provider');
  ok(/need.*review|All caught up/.test(primary.rows), 'Activity matching row surfaces pending review state');
  ok(primary.fits === 1 && primary.imported === 1, 'Import activity file and Imported activities rows render');
  ok(primary.hcFields === 0, 'primary page does not dump Health Connect field controls');
  ok(primary.height < 1300, `primary page stays concise (${primary.height}px)`);
  ok(!primary.garminRaw.includes('apiKey') && !primary.garminRaw.includes('token'), 'no credential keys enter app state');

  // Activity matching detail
  await openRow(page, 'connections.matching');
  const matching = await page.evaluate(() => ({
    title: document.querySelector('#settingsPageHost [data-page-title]')?.textContent?.trim(),
    cards: document.querySelectorAll('#settingsPageHost .cs-match').length,
    text: document.querySelector('#settingsPageHost')?.innerText || '',
    separate: document.querySelectorAll('[data-action="garmin-review-separate"]').length,
    ignore: document.querySelectorAll('[data-action="garmin-review-ignore"]').length,
    retry: document.querySelectorAll('[data-action="garmin-review-retry"]').length,
  }));
  ok(matching.title === 'Activity matching', `Activity matching opens as its own page (${matching.title})`);
  ok(matching.cards === 2, `two pending recordings render a comparison (${matching.cards})`);
  ok(/Garmin Connect/.test(matching.text) && /OpenHybrid/.test(matching.text) && /Riverside Trail Run/.test(matching.text), 'matching compares provider and OpenHybrid activity');
  ok(/Link to workout|Link/.test(matching.text) && /Keep separate/.test(matching.text) && /Ignore/.test(matching.text), 'matching actions are understandable');
  ok(matching.retry === 1, 'sync error offers Retry');
  await back(page);

  // Garmin detail
  await openRow(page, 'connections.garmin');
  const garmin = await page.evaluate(() => ({
    title: document.querySelector('#settingsPageHost [data-page-title]')?.textContent?.trim(),
    status: document.querySelector('#garminStatusLabel')?.textContent?.trim(),
    metrics: document.querySelectorAll('#settingsPageHost .cs-metric').length,
    sync: !!document.querySelector('[data-action="garmin-sync-now"]'),
    scope: document.querySelectorAll('[data-garmin-sync-toggle]').length,
    disconnect: !!document.querySelector('[data-action="garmin-disconnect"]'),
    measurements: /Available measurements/.test(document.querySelector('#settingsPageHost')?.textContent || ''),
  }));
  ok(garmin.title === 'Garmin Connect' && garmin.status === 'Connected', `Garmin detail shows provider status (${garmin.title} · ${garmin.status})`);
  ok(garmin.metrics >= 6, `Garmin measurements show compact metric tiles (${garmin.metrics})`);
  ok(garmin.sync && garmin.scope === 2 && garmin.disconnect && garmin.measurements, 'Garmin detail keeps sync, scope, measurements and separated disconnect');
  await page.click('[data-action="garmin-sync-now"]');
  await page.waitForFunction(() => {
    const raw = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
    return raw.garmin?.daily?.['2026-12-16']?.steps === 10555;
  }, null, { timeout: 8000 });
  ok(true, 'Garmin sync via native bridge updates the bounded daily store');
  await back(page);

  // Health Connect detail
  await openRow(page, 'connections.health-connect');
  const hc = await page.evaluate(() => ({
    title: document.querySelector('#settingsPageHost [data-page-title]')?.textContent?.trim(),
    status: document.querySelector('#hcStatusLabel')?.textContent?.trim(),
    fields: document.querySelectorAll('[data-hc-field]').length,
    enabled: [...document.querySelectorAll('[data-hc-field]')].every((el) => !el.disabled),
    stepGoal: document.querySelector('#settingsStepGoal')?.value,
    sync: !!document.querySelector('#hcSyncNowBtn'),
    disconnected: /Disconnect Health Connect/.test(document.querySelector('#settingsPageHost')?.innerText || ''),
  }));
  ok(hc.title === 'Health Connect' && hc.status === 'Connected', `Health Connect detail shows status (${hc.title} · ${hc.status})`);
  ok(hc.fields === 4 && hc.enabled, `four Health Connect field switches render enabled when connected (${hc.fields})`);
  ok(hc.stepGoal === '10,000', `step goal is grouped (${hc.stepGoal})`);
  ok(hc.sync && hc.disconnected, 'Health Connect keeps sync and separated disconnect');
  await page.click('#hcFieldRow_hrv .s-switch');
  await page.waitForTimeout(220);
  const hrvOff = await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').healthConnect?.syncFields?.hrv);
  ok(hrvOff === false, 'Health Connect field toggle persists');
  await page.click('#hcFieldRow_hrv .s-switch');
  await page.waitForTimeout(180);
  await page.click('#hcSyncNowBtn');
  await page.waitForTimeout(350);
  const hcAfter = await page.evaluate(() => {
    const stateRaw = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').healthConnect || {};
    return { connected: stateRaw.connected, permission: stateRaw.fieldStatus?.sleep?.permission };
  });
  ok(hcAfter.connected === true && hcAfter.permission === 'granted', 'Health Connect manual sync records grant status');
  await back(page);

  // Data sources & diagnostics
  await openRow(page, 'connections.diagnostics');
  const diagView = await page.evaluate(() => ({
    title: document.querySelector('#settingsPageHost [data-page-title]')?.textContent?.trim(),
    text: document.querySelector('#settingsPageHost')?.textContent || '',
    metrics: document.querySelectorAll('#connectedDiagnosticsFields .cs-diag-metric').length,
    sourceSelected: document.querySelector('.cs-source-option.is-selected')?.getAttribute('data-source'),
    exportVisible: !!document.querySelector('[data-action="download-connected-diagnostics"]'),
  }));
  ok(diagView.title === 'Data diagnostics', `diagnostics page opens (${diagView.title})`);
  ok(diagView.metrics >= 15, `field availability renders inside the secondary disclosure (${diagView.metrics})`);
  ok(diagView.sourceSelected === 'garmin' && diagView.exportVisible, 'source priority and sanitized export are prioritised');
  ok(/No credentials, tokens/.test(diagView.text), 'export privacy disclosure is visible');
  await page.click('.cs-source-option[data-source="health-connect"]');
  await page.waitForTimeout(250);
  const pref = await page.evaluate(() => ({
    setting: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').settings?.healthSourcePriority,
    selected: document.querySelector('.cs-source-option.is-selected')?.getAttribute('data-source'),
  }));
  ok(pref.setting === 'health-connect' && pref.selected === 'health-connect', 'source priority persists and re-renders');
  await page.click('.cs-source-option[data-source="garmin"]');
  await page.waitForTimeout(180);
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 6000 }),
    page.click('[data-action="download-connected-diagnostics"]'),
  ]);
  const exportedText = await readDownload(await download.path(), 'utf8');
  const exported = JSON.parse(exportedText);
  ok(download.suggestedFilename().startsWith('openhybrid-connected-diagnostics-'), `sanitized export filename (${download.suggestedFilename()})`);
  ok(exported.kind === 'openhybrid-connected-health-diagnostics' && exported.providers?.garmin?.healthFields?.length >= 15, 'sanitized export has provider field availability');
  ok(!exportedText.includes('10555') && !exportedText.includes('Riverside Trail Run') && !exportedText.includes('apiKey') && !/"token"/.test(exportedText), 'sanitized export excludes values, titles and credentials');

  // Layout matrix on the entry page (360/390/412 + 320 @200%) and detail page at 320 @200%.
  await backToHome(page);
  await openPage(page, 'connections.integrations');
  for (const [width, zoom] of [[360, 1], [390, 1], [412, 1], [320, 2]]) {
    await page.setViewportSize({ width, height: 844 });
    if (zoom === 2) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(120);
    const geometry = await page.evaluate(() => {
      const host = document.getElementById('settingsPageHost');
      const pageEl = host?.querySelector('.s-page');
      const small = [...(pageEl?.querySelectorAll('button') || [])].filter((button) => {
        const box = button.getBoundingClientRect(); return box.width > 0 && box.height > 0 && box.height < 43;
      }).length;
      // Measure the visible Settings page itself. documentElement.scrollWidth
      // also counts hidden background screens and fixed scrollbar geometry,
      // which reads as overflow on CI Linux even when this page fits.
      const vw = window.innerWidth;
      const pageRect = pageEl?.getBoundingClientRect();
      const visibleOverflow = !!pageEl && [...pageEl.querySelectorAll('*')].some((el) => {
        if (el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const rect = el.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) return false;
        return rect.left < -1 || rect.right > vw + 1;
      });
      return {
        docOverflow: (!!pageRect && (pageRect.left < -1 || pageRect.right > vw + 1)) || visibleOverflow,
        hostOverflow: !!host && host.scrollWidth > host.clientWidth + 1,
        pageOverflow: !!pageEl && pageEl.scrollWidth > pageEl.clientWidth + 1,
        small,
      };
    });
    ok(!geometry.docOverflow && !geometry.hostOverflow && !geometry.pageOverflow && geometry.small === 0,
      `${width}px${zoom === 2 ? ' @200%' : ''}: no overflow and 44px controls (${JSON.stringify(geometry)})`);
  }
  ok(errors.length === 0, `no page errors (${errors.join('; ') || 'none'})`);
  console.log(failures.length ? `connected-services-browser-check: FAIL (${failures.length})` : 'connected-services-browser-check: PASS');
  await context.close();
  await browser.close();
  server.close();
  process.exit(failures.length ? 1 : 0);
} catch (error) {
  console.error('connected-services-browser-check crashed:', error);
  await browser.close().catch(() => {});
  server.close();
  process.exit(1);
}
