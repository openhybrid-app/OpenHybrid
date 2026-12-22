// =============================================================================
// CONNECTED ATHLETE UX REDESIGN — before / after evidence captures + metrics
//
// Usage (from the redesigned branch):
//   node scripts/connected-athlete-redesign-capture.mjs --mode=after --out=docs/design/connected-athlete-redesign/after
//   node scripts/connected-athlete-redesign-capture.mjs --mode=before \
//     --root=<worktree at pre-redesign commit> --out=docs/design/connected-athlete-redesign/before
//
// The same deterministic synthetic fixture (scripts/lib/ux-redesign-fixture.mjs)
// drives both sides. Every capture asserts the intended subject is visible in
// the resulting viewport before saving. Writes index.json + measurements.json.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildUxFixture, TODAY } from './lib/ux-redesign-fixture.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback = '') => {
  const hit = process.argv.find((entry) => entry.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const MODE = arg('mode', 'after');
const APP_ROOT = path.resolve(arg('root', HERE));
const OUT = path.resolve(HERE, arg('out', `docs/design/connected-athlete-redesign/${MODE}`));
const ONLY = arg('only', '');
const MATRIX_FILTER = arg('matrix', '');
const rootFor = (surface) => {
  if (surface.id === 'training-load-overview') return '#hybridLoadOverview';
  if (surface.id === 'training-load-detail') return MODE === 'before' ? '#analytics-recovery' : '#analytics-training-load';
  return surface.root;
};
const rootForFull = (surface) => {
  if (surface.id === 'training-load-overview') return '#analytics-recovery';
  return rootFor(surface);
};
await mkdir(OUT, { recursive: true });

const runtime = await resolveChromium();
if (!runtime) { console.error('Chromium unavailable'); process.exit(1); }
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(APP_ROOT, rel);
    if (!file.startsWith(`${APP_ROOT}${path.sep}`) && file !== path.join(APP_ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

const MATRIX = [
  { tag: '390-dark', width: 390, height: 844, theme: 'dark', scale: 1 },
  { tag: '390-dark-full', width: 390, height: 844, theme: 'dark', scale: 1, full: true },
  { tag: '390-light', width: 390, height: 844, theme: 'light', scale: 1 },
  { tag: '360-dark', width: 360, height: 844, theme: 'dark', scale: 1 },
  { tag: '412-tall-phone-dark', width: 412, height: 915, theme: 'dark', scale: 1 },
  { tag: '430-dark', width: 430, height: 844, theme: 'dark', scale: 1 },
  { tag: '390-dark-200pct', width: 390, height: 844, theme: 'dark', scale: 2 },
];

const SURFACES = [
  { id: 'home-normal', scenario: 'normal', kind: 'home', root: '#view-home', subject: '#homeRecovery', scrollTo: '#homeRecovery', note: 'Home with normal recovery' },
  { id: 'home-reduced', scenario: 'reduced', kind: 'home', root: '#view-home', subject: '#homeRecovery', scrollTo: '#homeRecovery', note: 'Home with reduced recovery' },
  { id: 'home-nowearable', scenario: 'nowearable', kind: 'home', root: '#view-home', subject: '#homeRecovery', scrollTo: '#homeRecovery', note: 'Home without wearable data' },
  { id: 'train-preparation', scenario: 'reduced', kind: 'train', root: '#trainLanding', subject: '#trainLanding .tl-prep-details', scrollTo: '#trainLanding .tl-prep-details', note: 'Train preparation' },
  { id: 'progress-overview', scenario: 'normal', kind: 'progress', root: '#analytics-hub', subject: '#analytics-hub .hub-title', note: 'Progress overview' },
  { id: 'recovery-overview', scenario: 'reduced', kind: 'recovery', root: '#analytics-recovery', subject: '#analytics-recovery.active', note: 'Recovery overview' },
  { id: 'recovery-metric-detail', scenario: 'reduced', kind: 'recovery-metric', entity: 'recovery.resting-hr', root: '#analytics-recovery-metric', subject: '#analytics-recovery-metric.active', note: 'Recovery metric detail (resting heart rate)' },
  { id: 'hrv-detail', scenario: 'reduced', kind: 'recovery-metric', entity: 'recovery.hrv', root: '#analytics-recovery-metric', subject: '#analytics-recovery-metric.active', note: 'HRV detail' },
  { id: 'sleep-detail', scenario: 'reduced', kind: 'recovery-metric', entity: 'recovery.sleep', root: '#analytics-recovery-metric', subject: '#analytics-recovery-metric.active', note: 'Sleep detail' },
  { id: 'training-load-overview', scenario: 'normal', kind: 'training-load-overview', root: '#analytics-recovery', subject: '#hybridLoadOverview', scrollTo: '#hybridLoadOverview', note: 'Training load overview' },
  { id: 'training-load-detail', scenario: 'normal', kind: 'training-load-detail', root: '#analytics-recovery', subject: '#hybridLoadSection, #trainingLoadDetail', note: 'Training load detail' },
  { id: 'connected-services', scenario: 'conflict', kind: 'settings', route: 'integrations', root: '#settingsPageHost .s-page', subject: '#settingsPageHost .s-page__title', subjectText: 'Connected services', note: 'Connected Services' },
  { id: 'garmin-detail', scenario: 'conflict', kind: 'settings', route: 'garmin', beforeRoute: 'integrations', beforeScroll: '#garminProviderCard', root: '#settingsPageHost .s-page', subject: '#garminStatusLabel, #garminProviderCard', note: 'Garmin Connect detail' },
  { id: 'health-connect-detail', scenario: 'conflict', kind: 'settings', route: 'health-connect', beforeRoute: 'integrations', beforeScroll: '#hcStatusCard', root: '#settingsPageHost .s-page', subject: '#hcStatusLabel, #hcStatusCard', note: 'Health Connect detail' },
  { id: 'activity-matching', scenario: 'conflict', kind: 'settings', route: 'activity-matching', beforeRoute: 'integrations', beforeScroll: '[aria-labelledby="activityMatching-title"]', root: '#settingsPageHost .s-page', subject: '#activityMatching', subjectBefore: '[aria-labelledby="activityMatching-title"]', subjectText: 'Riverside Trail Run|Strength', note: 'Activity matching' },
  { id: 'diagnostics', scenario: 'conflict', kind: 'settings', route: 'diagnostics', root: '#settingsPageHost .s-page', subject: '#settingsPageHost .s-page__title', subjectText: 'Data diagnostics', note: 'Diagnostics' },
  { id: 'recovery-empty', scenario: 'empty', kind: 'recovery', root: '#analytics-recovery', subject: '#analytics-recovery.active', note: 'Recovery empty state' },
  { id: 'recovery-insufficient', scenario: 'insufficient', kind: 'recovery', root: '#analytics-recovery', subject: '#analytics-recovery.active', note: 'Recovery insufficient history' },
  { id: 'recovery-stale', scenario: 'stale', kind: 'recovery', root: '#analytics-recovery', subject: '#analytics-recovery.active', note: 'Recovery stale data' },
  { id: 'recovery-conflict', scenario: 'conflict', kind: 'recovery', root: '#analytics-recovery', subject: '#analytics-recovery.active', note: 'Recovery conflicting sources' },
];

async function hiddenAction(page, action, attrs = {}) {
  await page.evaluate(([act, data]) => {
    const button = document.createElement('button');
    button.setAttribute('data-action', act);
    for (const [key, value] of Object.entries(data)) button.setAttribute(key, value);
    button.style.display = 'none';
    document.body.appendChild(button);
    button.click();
    button.remove();
  }, [action, attrs]);
}

async function goProgress(page) {
  const nav = page.locator('.bottom-nav .nav-item[data-target="analytics"]').first();
  if (!(await page.locator('#analytics-hub.active').count())) {
    await nav.click();
    await page.waitForSelector('#analytics-hub.active', { timeout: 15000 });
  }
}

async function openRecoveryViaProgress(page) {
  await goProgress(page);
  if (!(await page.locator('#analytics-recovery.active').count())) {
    const bandDetail = page.locator('#analytics-hub [data-band="readiness"] .pg-band__head--detail');
    if (await bandDetail.count()) {
      await bandDetail.click();
    } else {
      await hiddenAction(page, 'open-analytics', { 'data-context': 'recovery', 'data-parent-context': 'hub' });
    }
    await page.waitForSelector('#analytics-recovery.active', { timeout: 15000 });
  }
  await page.waitForTimeout(450);
}

async function navigate(page, surface) {
  const base = `${BASE}/`;
  if (surface.kind === 'home') {
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForSelector('#view-home.active #homeTodayCard', { timeout: 15000 });
    await page.waitForTimeout(450);
    return;
  }
  if (surface.kind === 'train') {
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.click('.bottom-nav .nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .tl-prep-details', { timeout: 15000 });
    await page.waitForTimeout(350);
    const open = await page.$eval('#trainLanding .tl-prep-details', (el) => el.hasAttribute('open') || el.getAttribute('open') === '');
    if (!open) {
      await page.click('#trainLanding .tl-prep-details > summary');
      await page.waitForTimeout(200);
    }
    return;
  }
  if (surface.kind === 'progress') {
    await page.goto(base, { waitUntil: 'networkidle' });
    await goProgress(page);
    await page.waitForTimeout(400);
    return;
  }
  if (surface.kind === 'recovery') {
    await page.goto(base, { waitUntil: 'networkidle' });
    await openRecoveryViaProgress(page);
    return;
  }
  if (surface.kind === 'recovery-metric') {
    await page.goto(base, { waitUntil: 'networkidle' });
    if (MODE === 'after') {
      await openRecoveryViaProgress(page);
      await page.click(`#recoverySignalCards [data-context="recovery-metric"][data-entity="${surface.entity}"]`);
    } else {
      await hiddenAction(page, 'open-analytics', {
        'data-context': 'recovery-metric', 'data-entity': surface.entity, 'data-entity-name': surface.entity,
        'data-parent-context': 'recovery',
      });
    }
    await page.waitForSelector('#analytics-recovery-metric.active', { timeout: 10000 });
    await page.waitForTimeout(400);
    return;
  }
  if (surface.kind === 'training-load-overview') {
    await page.goto(base, { waitUntil: 'networkidle' });
    await openRecoveryViaProgress(page);
    await page.waitForSelector('#hybridLoadOverview', { timeout: 8000 });
    return;
  }
  if (surface.kind === 'training-load-detail') {
    await page.goto(base, { waitUntil: 'networkidle' });
    if (MODE === 'after') {
      await openRecoveryViaProgress(page);
      await page.waitForSelector('#hybridLoadOverview [data-context="training-load"]', { timeout: 8000 });
      await page.click('#hybridLoadOverview [data-context="training-load"]');
      await page.waitForSelector('#analytics-training-load.active', { timeout: 10000 });
    } else {
      await hiddenAction(page, 'open-analytics', { 'data-context': 'recovery-score', 'data-parent-context': 'hub' });
      await page.waitForSelector('#analytics-recovery.active', { timeout: 10000 });
      await page.waitForSelector('#hybridLoadSection', { timeout: 8000 });
    }
    await page.waitForTimeout(400);
    return;
  }
  if (surface.kind === 'settings') {
    const route = MODE === 'before' ? (surface.beforeRoute || surface.route) : surface.route;
    await page.goto(`${base}#/settings/${route}`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#settingsOverlay.active #settingsPageHost .s-page', { timeout: 15000 });
    await page.waitForTimeout(450);
    return;
  }
}

async function scrollTarget(page, surface) {
  const target = MODE === 'before' && surface.beforeScroll ? surface.beforeScroll : surface.scrollTo;
  if (target) {
    const handled = await page.evaluate((selector) => {
      const el = document.querySelector(selector);
      if (!el) return false;
      const host = document.getElementById('settingsPageHost');
      if (host && host.contains(el)) {
        const top = el.getBoundingClientRect().top - host.getBoundingClientRect().top + host.scrollTop;
        host.scrollTop = Math.max(0, top - 12);
      } else {
        const top = el.getBoundingClientRect().top + window.scrollY;
        window.scrollTo(0, Math.max(0, top - 10));
      }
      return true;
    }, target).catch(() => false);
    if (handled) await page.waitForTimeout(250);
  }
  if (surface.kind === 'training-load-detail' && MODE === 'before') {
    await page.evaluate(() => {
      const el = document.querySelector('#hybridLoadSection');
      if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 10));
    });
    await page.waitForTimeout(250);
  }
}

async function checkSubject(page, surface, { full = false } = {}) {
  const selectors = (MODE === 'before' && surface.subjectBefore ? surface.subjectBefore : surface.subject).split(',').map((s) => s.trim());
  const textPattern = surface.subjectText ? String(surface.subjectText) : '';
  return page.evaluate(({ selectors, textPattern, full, scrollTarget }) => {
    let found = null;
    for (const selector of selectors) {
      for (const el of document.querySelectorAll(selector)) {
        const rect = el.getBoundingClientRect();
        const styles = getComputedStyle(el);
        if (styles.display === 'none' || styles.visibility === 'hidden' || rect.width < 1 || rect.height < 1) continue;
        const inView = full || (rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth);
        if (!inView) continue;
        if (textPattern) {
          const regex = new RegExp(textPattern, 'i');
          if (!regex.test(el.textContent || '')) continue;
        }
        found = { selector, top: Math.round(rect.top), bottom: Math.round(rect.bottom), height: Math.round(rect.height), text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120) };
        break;
      }
      if (found) break;
    }
    const activeRoot = document.querySelector(scrollTarget || 'body');
    return { ok: !!found, found, rootText: (activeRoot?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200) };
  }, { selectors, textPattern, full, scrollTarget: rootFor(surface) });
}

async function measure(page, surface) {
  return page.evaluate((rootSelector) => {
    const root = document.querySelector(rootSelector) || document.body;
    const visible = (el) => {
      const rect = el.getBoundingClientRect();
      const styles = getComputedStyle(el);
      return styles.display !== 'none' && styles.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    };
    const rect = root.getBoundingClientRect();
    const pageHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight, rect.height + Math.max(0, window.scrollY));
    const bodyText = root.innerText || '';
    const words = bodyText.trim() ? bodyText.trim().split(/\s+/).length : 0;
    const buttons = [...root.querySelectorAll('button')].filter(visible);
    const actionFill = getComputedStyle(document.documentElement).getPropertyValue('--action-fill').trim();
    const probe = document.createElement('span');
    probe.style.color = 'var(--action-fill)';
    document.body.appendChild(probe);
    const fillRgb = getComputedStyle(probe).color;
    probe.remove();
    const prominent = buttons.filter((button) => {
      const bg = getComputedStyle(button).backgroundColor;
      const cls = String(button.className || '');
      return bg === fillRgb || /cs-primary|rc-btn(?!.*quiet)|today-card__cta|tl-today__primary/.test(cls);
    });
    const smallTargets = buttons.filter((button) => {
      const box = button.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && box.height < 43.5;
    }).length;
    const rawIso = /\b\d{4}-\d{2}-\d{2}\b/.test(bodyText);
    return {
      pageHeight: Math.round(pageHeight),
      viewportLengths: Math.round((pageHeight / 844) * 10) / 10,
      wordCount: words,
      primaryActions: prominent.length,
      buttonCount: buttons.length,
      smallTargets,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      rawIsoVisible: rawIso,
      firstScreenText: bodyText.replace(/\s+/g, ' ').trim().slice(0, 220),
    };
  }, rootFor(surface));
}

async function expandFull(page, surface, width, height) {
  if (surface.kind === 'settings') {
    await page.evaluate(() => {
      window.scrollTo(0, 0);
      const host = document.getElementById('settingsPageHost');
      const overlay = document.getElementById('settingsOverlay');
      const pageEl = host?.querySelector('.s-page');
      if (!host || !pageEl) return;
      host.scrollTop = 0;
      const needed = Math.min(9000, pageEl.scrollHeight + 100);
      host.style.height = `${needed}px`;
      host.style.maxHeight = 'none';
      host.style.overflow = 'visible';
      if (overlay) overlay.style.height = `${needed}px`;
    });
    const needed = await page.evaluate(() => {
      const host = document.getElementById('settingsPageHost');
      return Math.min(9000, Math.max(844, host?.scrollHeight || 844));
    });
    await page.setViewportSize({ width, height: Math.max(844, needed) });
    await page.waitForTimeout(300);
    return;
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  const needed = await page.evaluate((rootSelector) => {
    const root = document.querySelector(rootSelector) || document.body;
    const rect = root.getBoundingClientRect();
    return Math.min(9000, Math.max(844, Math.max(
      document.documentElement.scrollHeight,
      document.body.scrollHeight,
      rect.height + window.scrollY,
    ) + 90));
  }, rootForFull(surface));
  await page.setViewportSize({ width, height: Math.ceil(needed) });
  await page.waitForTimeout(320);
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const manifest = [];
const measurements = [];
let failures = 0;
try {
  const surfaces = ONLY ? SURFACES.filter((surface) => surface.id.includes(ONLY)) : SURFACES;
  const matrix = MATRIX_FILTER ? MATRIX.filter((entry) => entry.tag.includes(MATRIX_FILTER)) : MATRIX;
  for (const surface of surfaces) {
    for (const cell of matrix) {
      const context = await createBrowserContext(browser, {
        viewport: { width: cell.width, height: cell.height }, timezoneId: 'Australia/Sydney', colorScheme: cell.theme,
      });
      const state = buildUxFixture(surface.scenario, { theme: cell.theme });
      await context.addInitScript(([key, value]) => localStorage.setItem(key, value), ['hybrid_engine_v2_state', JSON.stringify(state)]);
      await context.addInitScript(pinClock, Date.parse(`${TODAY}T09:00:00+11:00`));
      await context.addInitScript(() => { window.showSaveFilePicker = undefined; });
      await context.addInitScript(() => {
        window.__gmCB = {};
        window.HybridGarminBridge = {
          getAvailabilityStatus: () => 'AVAILABLE',
          getStatus: (id) => window.__gmCB[id](JSON.stringify({ ok: true, configured: true, tokenCached: true, keyExpiresAt: null })),
          saveApiKey: (_key, id) => window.__gmCB[id](JSON.stringify({ ok: true, configured: true, connected: true, keyExpiresAt: null })),
          clearCredentials: (id) => window.__gmCB[id](JSON.stringify({ ok: true })),
          downloadActivity: (_id, cb) => window.__gmCB[cb](JSON.stringify({ ok: false, code: 'not-found' })),
          sync: (requestJson, id) => window.__gmCB[id](JSON.stringify({ ok: true, keyExpiresAt: null, results: [] })),
        };
        window.__hcCB = {};
        window.HybridHealthBridge = {
          getAvailabilityStatus: () => 'AVAILABLE',
          getLastBackgroundSync: (id) => window.__hcCB[id](JSON.stringify({ ok: true, syncedAt: '2026-12-16T08:00:00Z', grantedFields: ['steps', 'restingHR', 'hrv', 'sleep'], fieldCount: 4 })),
          requestPermissions: (_fields, id) => window.__hcCB[id](JSON.stringify({ granted: ['steps', 'restingHR', 'hrv', 'sleep'], denied: [] })),
          readHealthDataByDay: (_s, _e, _f, id) => window.__hcCB[id](JSON.stringify({ granted: [], days: [], errors: [] })),
        };
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await navigate(page, surface);
      if (cell.scale === 2) {
        await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
        await page.waitForTimeout(200);
      }
      await scrollTarget(page, surface);
      const metrics = await measure(page, surface);
      const subject = await checkSubject(page, surface, { full: false });
      if (!subject.ok) { failures += 1; console.error(`SUBJECT NOT VISIBLE: ${surface.id} ${cell.tag} → ${JSON.stringify(subject)}`); }
      if (cell.full) {
        // Subject assertions for full captures are existence-based (the page is expanded below).
        const needed = await page.evaluate((rootSelector) => {
          if (document.getElementById('settingsOverlay')?.classList.contains('active')) {
            const host = document.getElementById('settingsPageHost');
            return Math.min(9000, Math.max(844, host?.scrollHeight || 844));
          }
          const root = document.querySelector(rootSelector) || document.body;
          const rect = root.getBoundingClientRect();
          return Math.min(9000, Math.max(844, Math.max(document.documentElement.scrollHeight, document.body.scrollHeight, rect.height + window.scrollY) + 90));
        }, rootForFull(surface));
        await expandFull(page, surface, cell.width, cell.height);
        const fullSubject = await checkSubject(page, surface, { full: true });
        if (!fullSubject.ok) { failures += 1; console.error(`FULL SUBJECT MISSING: ${surface.id} ${cell.tag} → ${JSON.stringify(fullSubject)}`); }
      }
      const name = `${surface.id}-${cell.tag}.jpg`;
      await page.screenshot({ path: path.join(OUT, name), type: 'jpeg', quality: 82, fullPage: false });
      const entry = {
        name, tag: cell.tag, surface: surface.id, note: surface.note, scenario: surface.scenario,
        width: cell.width, height: cell.height, theme: cell.theme, scale: cell.scale, full: !!cell.full,
        mode: MODE, subjectVisible: subject.ok, errors,
      };
      manifest.push(entry);
      measurements.push({ ...entry, metrics });
      if (errors.length) console.error(`ERRORS ${surface.id} ${cell.tag}: ${errors.join(' | ')}`);
      console.log(`${surface.id} [${cell.tag}] ${metrics.pageHeight}px ${metrics.viewportLengths}vh words=${metrics.wordCount} actions=${metrics.primaryActions} overflow=${metrics.overflowX ? 'YES' : 'no'} small=${metrics.smallTargets}`);
      await context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
let finalManifest = manifest;
let finalMeasurements = measurements;
if (ONLY || MATRIX_FILTER) {
  const surfacesCaptured = new Set(manifest.map((entry) => entry.surface));
  const oldIndex = await readFile(path.join(OUT, `index-${MODE}.json`), 'utf8').then(JSON.parse).catch(() => ({ captures: [] }));
  const oldMeasure = await readFile(path.join(OUT, `measurements-${MODE}.json`), 'utf8').then(JSON.parse).catch(() => ({ rows: [] }));
  finalManifest = [...(oldIndex.captures || []).filter((entry) => !surfacesCaptured.has(entry.surface)), ...manifest];
  finalMeasurements = [...(oldMeasure.rows || []).filter((entry) => !surfacesCaptured.has(entry.surface)), ...measurements];
}
await writeFile(path.join(OUT, `index-${MODE}.json`), `${JSON.stringify({ mode: MODE, generatedAt: new Date().toISOString(), captures: finalManifest }, null, 2)}\n`);
await writeFile(path.join(OUT, `measurements-${MODE}.json`), `${JSON.stringify({ mode: MODE, generatedAt: new Date().toISOString(), rows: finalMeasurements }, null, 2)}\n`);
console.log(`Captured ${manifest.length} ${MODE} screenshots → ${path.relative(HERE, OUT)}${failures ? ` (${failures} subject failures)` : ''}`);
if (failures) process.exit(1);
