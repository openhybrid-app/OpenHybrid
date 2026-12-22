// =============================================================================
// PROGRESS & ANALYTICS 2.0 — rendered evidence capture (documentation aid)
//
//   node scripts/progress-v2-capture.mjs --out=docs/screenshots/progress-analytics-2/after
//
// Uses the deterministic synthetic athlete on a pinned clock. Captures the
// redesigned hub, 7D/custom ranges, interactive chart, record book, training
// map, compare-periods sheet, records sheet, exercise analytics, year heatmap,
// photo comparison at 320/390/412 in Light/Studio dark and 200% text, plus the
// real exported Progress/exercise share-card PNGs. No real athlete data is used.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_STORAGE_KEY, SYNTHETIC_CLOCK_MS, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.find((arg) => arg.startsWith('--out='));
const OUT = path.resolve(ROOT, outArg ? outArg.slice('--out='.length) : 'docs/screenshots/progress-analytics-2/after');
const only = process.argv.find((arg) => arg.startsWith('--only='))?.slice('--only='.length) || '';

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2',
};
const server = createServer(async (req, res) => {
  try {
    const rel = (req.url || '/') === '/' ? 'index.html'
      : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const body = await readFile(path.resolve(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const runtime = await resolveChromium();
if (!runtime) {
  console.error('progress-v2 capture: no Chromium available');
  process.exit(1);
}
const { chromium, executablePath } = runtime;

const MODES = [
  { key: '390-light', theme: 'light', width: 390, scale: 1 },
  { key: '390-dark', theme: 'dark', width: 390, scale: 1 },
  { key: '320-light', theme: 'light', width: 320, scale: 1 },
  { key: '412-light', theme: 'light', width: 412, scale: 1 },
  { key: '412-dark', theme: 'dark', width: 412, scale: 1 },
  { key: '390-light-200', theme: 'light', width: 390, scale: 2 },
  { key: '320-dark-200', theme: 'dark', width: 320, scale: 2 },
].filter((mode) => !only || mode.key === only);
const FOCUSED = new Set(['390-light', '390-dark']);

const openHub = async (page) => {
  await page.evaluate(() => {
    const cta = document.createElement('button');
    cta.setAttribute('data-action', 'open-analytics');
    cta.setAttribute('data-context', 'hub');
    cta.style.display = 'none';
    document.body.appendChild(cta);
    cta.click();
    cta.remove();
  });
  await page.waitForSelector('#analytics-hub.active .pg2-overview, #analytics-hub.active .pg-band', { timeout: 15000 });
  await page.waitForTimeout(350);
};

const disableWebShare = async (page) => {
  // Capture the download path so the exported PNG is the same bytes the app
  // saves on desktop; headless Chromium on macOS otherwise exposes Web Share.
  await page.evaluate(() => {
    try {
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
      Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
    } catch { /* ignore */ }
  });
};

const downloadCard = async (page, selector, name) => {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 20000 }),
    page.click(selector),
  ]);
  await download.saveAs(path.join(OUT, name));
};

const dismissOverlay = async (page) => {
  await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
  await page.waitForTimeout(180);
};

const scrollTo = async (page, selector, block = 'start') => {
  await page.evaluate(([sel, pos]) => document.querySelector(sel)?.scrollIntoView({ block: pos }), [selector, block]);
  await page.waitForTimeout(250);
};

const shot = async (page, name) => {
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
};

async function pngBuffer(page, fromColor, toColor) {
  const dataUrl = await page.evaluate(([a, b]) => {
    const canvas = document.createElement('canvas');
    canvas.width = 480; canvas.height = 640;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 480, 640);
    grad.addColorStop(0, a); grad.addColorStop(1, b);
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 480, 640);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillRect(52, 120, 376, 34);
    ctx.fillRect(52, 490, 376, 34);
    return canvas.toDataURL('image/png');
  }, [fromColor, toColor]);
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

async function pickInto(page, selector, name, buffer) {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 10000 }),
    page.click(selector),
  ]);
  await chooser.setFiles({ name, mimeType: 'image/png', buffer });
}

const overflow = (page) => page.evaluate(() => ({
  document: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  body: document.body.scrollWidth - document.body.clientWidth,
}));

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const evidence = [];

try {
  for (const mode of MODES) {
    const state = buildSyntheticAthleteState({ theme: mode.theme, palette: 'midnight', weightUnit: 'kg' });
    const context = await createBrowserContext(browser, {
      viewport: { width: mode.width, height: 900 },
      timezoneId: SYNTHETIC_TIMEZONE,
      colorScheme: mode.theme,
      acceptDownloads: true,
    });
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    await context.addInitScript(([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    await disableWebShare(page);
    await dismissOverlay(page);
    if (mode.scale === 2) {
      await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
      await page.waitForTimeout(300);
    }
    await openHub(page);
    await dismissOverlay(page);

    const geometry = await page.evaluate(() => {
      const hub = document.getElementById('analytics-hub');
      const hero = hub?.querySelector('.pg2-hero');
      const record = hub?.querySelector('.pg2-record');
      const map = hub?.querySelector('.pg2-map__card');
      const buttons = [...(hub?.querySelectorAll('button') || [])].map((button) => {
        const box = button.getBoundingClientRect();
        return {
          label: (button.getAttribute('aria-label') || button.textContent || '').trim().slice(0, 40),
          w: Math.round(box.width), h: Math.round(box.height),
        };
      }).filter((button) => button.w > 0 && button.h > 0);
      const rangeChips = [...(hub?.querySelectorAll('[data-pg-range]') || [])];
      return {
        vw: document.documentElement.clientWidth,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        rangeChips: rangeChips.length,
        selectedRange: rangeChips.find((chip) => chip.getAttribute('aria-pressed') === 'true')?.getAttribute('data-pg-range') || '',
        summaryCells: hub?.querySelectorAll('.pg2-hero .pg-summary__cell').length || 0,
        heroHeight: Math.round(hero?.getBoundingClientRect().height || 0),
        recordCount: hub?.querySelectorAll('.pg2-record').length || 0,
        pinnedCards: hub?.querySelectorAll('.pg2-pin').length || 0,
        mapMounted: !!hub?.querySelector('.pg2-map .session-map'),
        anatomyGroups: new Set([...(hub?.querySelectorAll('.pg2-map [data-pg-anatomy-muscle]') || [])].map((node) => node.getAttribute('data-pg-anatomy-muscle'))).size,
        recordHeight: Math.round(record?.getBoundingClientRect().height || 0),
        mapHeight: Math.round(map?.getBoundingClientRect().height || 0),
        chartRows: hub?.querySelectorAll('.pg2-chart .chart-data tbody tr').length || 0,
        smallButtons: buttons.filter((button) => button.h < 43 || button.w < 43),
      };
    });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(120);
    await shot(page, `hub-overview-${mode.key}`);

    // 7D rolling range: daily weekday buckets and aligned previous week.
    await page.click('#analytics-hub [data-pg-range="7d"]');
    await page.waitForTimeout(300);
    const sevenDay = await page.evaluate(() => ({
      selected: document.querySelector('#analytics-hub [data-pg-range][aria-pressed="true"]')?.getAttribute('data-pg-range') || '',
      rows: document.querySelectorAll('#analytics-hub .pg2-chart .chart-data tbody tr').length,
      labels: [...document.querySelectorAll('#analytics-hub .pg2-chart .ichart__x')].map((node) => node.textContent.trim()),
      eyebrow: document.querySelector('#analytics-hub .pg2-overview .pg2-eyebrow')?.textContent?.trim() || '',
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(120);
    if (FOCUSED.has(mode.key)) await shot(page, `hub-7d-${mode.key}`);
    await page.click('#analytics-hub [data-pg-range="30d"]');
    await page.waitForTimeout(260);

    // Custom date range panel (discreet calendar control).
    await page.click('#analytics-hub [data-pg-custom-toggle]');
    await page.waitForTimeout(180);
    const customPanel = await page.evaluate(() => {
      const panel = document.querySelector('#analytics-hub .pg-custom__panel');
      const box = panel?.getBoundingClientRect();
      return {
        open: !!panel && getComputedStyle(panel).display !== 'none',
        left: Math.round(box?.left || 0),
        right: Math.round(box?.right || 0),
        vw: document.documentElement.clientWidth,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    if (FOCUSED.has(mode.key)) await shot(page, `hub-custom-${mode.key}`);
    await page.click('#analytics-hub [data-pg-custom-toggle]');
    await page.waitForTimeout(150);

    await scrollTo(page, '.pg2-pinned', 'start');
    if (FOCUSED.has(mode.key) && await page.locator('.pg2-pinned').count()) await shot(page, `hub-pinned-${mode.key}`);
    await scrollTo(page, '.pg2-records', 'start');
    await shot(page, `hub-records-${mode.key}`);
    await scrollTo(page, '.pg2-map', 'start');
    await shot(page, `hub-map-${mode.key}`);

    // Compare periods sheet — checks table fit and vertical scroll.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(120);
    const compareBtnHeight = await page.$eval('#analytics-hub [data-action="open-progress-compare"]', (el) => Math.round(el.getBoundingClientRect().height));
    await page.click('#analytics-hub [data-action="open-progress-compare"]');
    await page.waitForSelector('#progressCompareSheet.active', { timeout: 5000 });
    await page.waitForTimeout(320);
    const compare = await page.evaluate(() => {
      const table = document.querySelector('#progressCompareSheet .pc-table');
      const wrap = document.querySelector('#progressCompareSheet .pc-table__wrap');
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        periods: document.querySelectorAll('#progressCompareSheet .pc-period').length,
        metricRows: table?.querySelectorAll('tbody tr').length || 0,
        tableFits: !!table && !!wrap && table.scrollWidth <= wrap.clientWidth + 1,
        focus: document.activeElement?.getAttribute('data-pc-select') || '',
      };
    });
    if (FOCUSED.has(mode.key)) {
      await shot(page, `compare-sheet-${mode.key}`);
      await page.evaluate(() => {
        const scroll = document.querySelector('#progressCompareSheet .pc__scroll')?.parentElement;
        scroll?.scrollTo(0, 560);
      });
      await page.waitForTimeout(180);
      await shot(page, `compare-sheet-details-${mode.key}`);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('#progressCompareSheet [data-action="close-progress-compare"]');
    await page.waitForTimeout(260);

    // Records sheet.
    await page.click('#analytics-hub [data-action="open-records"]');
    await page.waitForSelector('.records-sheet.active', { timeout: 5000 });
    await page.waitForTimeout(320);
    const records = await page.evaluate(() => ({
      hero: document.querySelectorAll('.records-hero__stat').length,
      featured: document.querySelectorAll('.records-featured').length,
      method: !!document.querySelector('.records-method'),
      rows: document.querySelectorAll('.records-table__row').length,
      feed: document.querySelectorAll('.records-feed__row').length,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      focus: document.activeElement?.id || '',
    }));
    if (FOCUSED.has(mode.key)) await shot(page, `records-sheet-${mode.key}`);
    await page.evaluate(() => document.querySelector('.records-sheet [data-action="close-records"]')?.click());
    await page.waitForTimeout(280);

    // Exercise analytics — chart-led detail from the first archived record row.
    await openHub(page);
    const exerciseTrigger = page.locator('#analytics-hub .pg2-record').first();
    let exercise = null;
    if (await exerciseTrigger.count()) {
      await exerciseTrigger.click();
      await page.waitForSelector('#analytics-strength-entity.active', { timeout: 5000 });
      await page.waitForTimeout(400);
      exercise = await page.evaluate(() => ({
        rangeChips: document.querySelectorAll('#analytics-strength-entity [data-exercise-range]').length,
        chartPoints: document.querySelectorAll('#analytics-strength-entity [data-exercise-point]').length,
        pin: !!document.querySelector('#analytics-strength-entity [data-action="progress-pin-exercise"]'),
        share: !!document.querySelector('#analytics-strength-entity [data-action="share-exercise-progress"]'),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }));
      if (FOCUSED.has(mode.key)) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(120);
        await shot(page, `exercise-analytics-${mode.key}`);
        await scrollTo(page, '#analytics-strength-entity .an-ex-chart-panel', 'start');
        await shot(page, `exercise-chart-${mode.key}`);
      }
      await page.click('#view-analytics .subview-back-btn');
      await page.waitForSelector('#analytics-hub.active', { timeout: 5000 });
      await page.waitForTimeout(280);
    }

    // Year heatmap — compact annual strip and active-quarter tabs.
    let year = null;
    await page.click('.pg-reviews__seg[data-context="weekly-review"]');
    await page.waitForSelector('#analytics-weekly-review.active', { timeout: 5000 });
    await page.waitForTimeout(300);
    await page.click('#analytics-weekly-review [data-an-tab="year"]');
    await page.waitForTimeout(420);
    year = await page.evaluate(() => ({
      annualWeeks: document.querySelectorAll('#analytics-weekly-review .pg-year__strip-week').length,
      quarterTabs: document.querySelectorAll('#analytics-weekly-review .pg-year__tab').length,
      visibleMonths: [...document.querySelectorAll('#analytics-weekly-review .pg-year__month')].filter((node) => !node.hidden).length,
      totalMonths: document.querySelectorAll('#analytics-weekly-review .pg-year__month').length,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    if (FOCUSED.has(mode.key)) await shot(page, `year-heatmap-${mode.key}`);

    // Real exported share-card PNGs (after all screenshots so the download
    // toast never appears in a captured surface).
    if (mode.key === '390-dark') {
      await openHub(page);
      await page.waitForSelector('#analytics-hub.active .pg2-overview', { timeout: 15000 });
      await downloadCard(page, '#analytics-hub [data-action="share-progress"]', 'export-progress-card-390-dark.png');
      await page.locator('#analytics-hub .pg2-record').first().click();
      await page.waitForSelector('#analytics-strength-entity.active', { timeout: 6000 });
      await downloadCard(page, '#analytics-strength-entity [data-action="share-exercise-progress"]', 'export-exercise-card-390-dark.png');
    }

    evidence.push({ mode, geometry, sevenDay, customPanel, compareBtnHeight, compare, records, exercise, year, errors });
    await context.close();
  }

// Photo comparison: Side-by-side / Split view at 390 Light, 390 Studio dark
// and 320 dark 200% text, using two real images picked through the dated entry.
const PHOTO_MODES = [
  { key: '390-light', theme: 'light', width: 390, scale: 1 },
  { key: '390-dark', theme: 'dark', width: 390, scale: 1 },
  { key: '320-dark-200', theme: 'dark', width: 320, scale: 2 },
].filter((mode) => !only || mode.key === only);
for (const mode of PHOTO_MODES) {
  const state = buildSyntheticAthleteState({ theme: mode.theme, palette: 'midnight', weightUnit: 'kg' });
  const context = await createBrowserContext(browser, {
    viewport: { width: mode.width, height: 900 },
    timezoneId: SYNTHETIC_TIMEZONE,
    colorScheme: mode.theme,
    acceptDownloads: true,
  });
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForTimeout(450);
  await dismissOverlay(page);
  if (mode.scale === 2) {
    await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
    await page.waitForTimeout(250);
  }
  await openHub(page);
  await dismissOverlay(page);
  await page.click('#analytics-hub [data-band="body"] [data-context="measures"]');
  await page.waitForSelector('#analytics-measures.active', { timeout: 10000 });
  const photoA = await pngBuffer(page, '#22d3ee', '#8b5cf6');
  const photoB = await pngBuffer(page, '#f59e0b', '#ef4444');
  const addPhotoEntry = async (buffer, weight, dateISO) => {
    await page.click('#analytics-measures .ms-screen__add');
    await page.waitForSelector('#measurementsSheet.active', { timeout: 5000 });
    if (dateISO) {
      await page.fill('#msSheetDate', dateISO);
      await page.dispatchEvent('#msSheetDate', 'change');
    }
    await pickInto(page, '#msSheetPhoto [data-ms-photo-pick="library"]', 'progress.png', buffer);
    await page.waitForFunction(() => {
      const preview = document.querySelector('#msSheetPhotoPreview canvas, #msSheetPhotoPreview img');
      return Boolean(preview) && (preview.tagName === 'CANVAS' ? preview.width > 0 : Boolean(preview.getAttribute('src')));
    }, { timeout: 8000 });
    await page.fill('#msSheet_weight', String(weight));
    await page.click('[data-action="save-measurements-sheet"]');
    await page.waitForFunction(() => !document.getElementById('measurementsSheet')?.classList.contains('active'), { timeout: 8000 });
    await page.waitForTimeout(200);
  };
  await addPhotoEntry(photoA, 78.4, '');
  await addPhotoEntry(photoB, 79.1, '2026-11-23');
  await page.click('#analytics-measures .ms-screen__seeall');
  await page.waitForSelector('#analytics-measures .ms-library', { timeout: 5000 });
  await page.click('#analytics-measures .ms-library__open');
  await page.waitForSelector('#photoViewer.active', { timeout: 5000 });
  const options = await page.$$eval('#photoViewerComparePick option', (nodes) => nodes.map((node) => node.value).filter(Boolean));
  if (options.length) {
    await page.selectOption('#photoViewerComparePick', options[0]);
    await page.waitForFunction(() => {
      const a = document.getElementById('photoViewerImgA');
      const b = document.getElementById('photoViewerImgB');
      return a?.naturalWidth > 0 && b?.naturalWidth > 0;
    }, { timeout: 8000 });
    await page.click('#photoViewerCompareModes [data-pv-compare-mode="split"]');
    await page.waitForFunction(() => {
      const split = document.getElementById('photoViewerSplit');
      const a = document.getElementById('photoViewerSplitA');
      const b = document.getElementById('photoViewerSplitB');
      return split && !split.hidden && a?.naturalWidth > 0 && b?.naturalWidth > 0;
    }, { timeout: 8000 });
    await page.locator('#photoViewerSplitRange').fill('72');
    await page.waitForTimeout(220);
  }
  const photo = await page.evaluate(() => {
    const split = document.getElementById('photoViewerSplit');
    return {
      options: document.querySelectorAll('#photoViewerComparePick option').length,
      splitVisible: !!split && !split.hidden,
      split: split?.style.getPropertyValue('--pv-split') || '',
      modes: document.querySelectorAll('#photoViewerCompareModes [data-pv-compare-mode]').length,
      rangeHeight: Math.round(document.getElementById('photoViewerSplitRange')?.getBoundingClientRect().height || 0),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  photo.errors = errors;
  await shot(page, `photo-split-${mode.key}`);
  const row = evidence.find((entry) => entry.mode.key === mode.key);
  if (row) row.photo = photo;
  await context.close();
}


} finally {
  await browser.close();
  server.close();
}

await writeFile(path.join(OUT, 'geometry.json'), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(`Progress 2.0 capture written to ${OUT}`);
for (const row of evidence) {
  console.log(`${row.mode.key}: overflow=${row.geometry.overflow} smallButtons=${row.geometry.smallButtons.length} compareTableFits=${row.compare.tableFits} errors=${row.errors.length}`);
}
