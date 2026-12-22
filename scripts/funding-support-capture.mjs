// =============================================================================
// SUPPORT OPENHYBRID — real-browser capture and geometry/contrast verification
//
//   node scripts/funding-support-capture.mjs --out <dir>
//
// Uses the real bundled app and the deterministic synthetic athlete. The
// production Settings → About support entry renders against the verified
// destination https://ko-fi.com/openhybrid. No network request is made.
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import {
  SYNTHETIC_CLOCK_MS,
  SYNTHETIC_STORAGE_KEY,
  SYNTHETIC_TIMEZONE,
  buildSyntheticAthleteState,
} from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.indexOf('--out');
if (outArg < 0 || !process.argv[outArg + 1]) {
  console.error('usage: node scripts/funding-support-capture.mjs --out <dir>');
  process.exit(2);
}
const OUT = path.resolve(process.argv[outArg + 1]);
const OFFICIAL_URL = 'https://ko-fi.com/openhybrid';

const runtime = await resolveChromium();
if (!runtime) { console.error('Chromium is unavailable'); process.exit(1); }
const { chromium, executablePath } = runtime;
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.md': 'text/plain',
};
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

const failures = [];
const check = (condition, label) => { if (!condition) { failures.push(label); console.error(`FAIL: ${label}`); } };

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });

async function openAbout({ width, height = 844, theme, scale = 1 }) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height },
    deviceScaleFactor: 2,
    timezoneId: SYNTHETIC_TIMEZONE,
    colorScheme: theme,
  });
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(buildSyntheticAthleteState({ theme }))]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  const koFiRequests = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('request', (request) => { if (request.url().includes('ko-fi.com')) koFiRequests.push(request.url()); });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#homeWeekStrip', { timeout: 30000 });
  await page.click('#homeSettingsBtn');
  await page.waitForSelector('#settingsOverlay.active');
  await page.click('#settingsPageHost [data-action="open-settings-category"][data-context="app-support"]');
  await page.waitForSelector('#settingsPageHost .s-page');
  await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="about"]');
  await page.waitForSelector('#settingsPageHost a[href="https://ko-fi.com/openhybrid"]');
  await page.waitForSelector('#settingsPageHost a[href="mailto:support@openhybrid.app"]');
  await page.waitForSelector('#settingsPageHost a[href="mailto:security@openhybrid.app"]');
  const initial = await page.evaluate(() => ({
    helpLinks: document.querySelectorAll('#settingsPageHost .s-row[href], #settingsPageHost a.s-row[href]').length,
    mailtos: [...document.querySelectorAll('#settingsPageHost a[href^="mailto:"]')].map((a) => a.getAttribute('href')),
    copies: [...document.querySelectorAll('#settingsPageHost [data-copy-email]')].map((b) => b.getAttribute('data-copy-email')),
    koFi: document.querySelector('#settingsPageHost a[href="https://ko-fi.com/openhybrid"]')?.getAttribute('href') || '',
  }));
  check(initial.koFi === OFFICIAL_URL, `${width}/${theme}/x${scale}: official Ko-fi link visible`);
  check(initial.mailtos.includes('mailto:support@openhybrid.app') && initial.mailtos.includes('mailto:security@openhybrid.app'),
    `${width}/${theme}/x${scale}: support/security mailto actions present`);
  check(initial.copies.includes('support@openhybrid.app') && initial.copies.includes('security@openhybrid.app'),
    `${width}/${theme}/x${scale}: copy-email fallbacks present`);
  if (scale === 2) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.evaluate(() => {
    const group = document.querySelector('#settingsPageHost a[href="https://ko-fi.com/openhybrid"]')?.closest('.s-group');
    group?.scrollIntoView({ block: 'center' });
  });
  await page.waitForTimeout(260);
  const metrics = await page.evaluate(() => {
    const parseColor = (value) => {
      const match = String(value || '').match(/rgba?\(([^)]+)\)/);
      if (!match) return null;
      const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
      return parts.length >= 3 ? { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 } : null;
    };
    const composite = (fg, bg) => ({
      r: fg.r * fg.a + bg.r * (1 - fg.a),
      g: fg.g * fg.a + bg.g * (1 - fg.a),
      b: fg.b * fg.a + bg.b * (1 - fg.a),
      a: 1,
    });
    const luminance = (color) => {
      const channels = [color.r, color.g, color.b].map((value) => {
        const x = value / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const contrast = (fg, bg) => {
      const a = luminance(fg);
      const b = luminance(bg);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };
    const host = document.getElementById('settingsPageHost');
    const pageEl = host.querySelector('.s-page');
    const link = host.querySelector('a[href="https://ko-fi.com/openhybrid"]');
    const group = link.closest('.s-group');
    const label = link.querySelector('.s-row__label');
    const summary = link.querySelector('.s-row__value');
    const footnote = group.querySelector('.s-group__footnote');
    const icon = link.querySelector('.s-icon');
    const bgFor = (el) => {
      let cursor = el;
      const layers = [];
      while (cursor && cursor !== document.documentElement) {
        const color = parseColor(getComputedStyle(cursor).backgroundColor);
        if (color && color.a > 0) {
          layers.push(color);
          if (color.a >= 0.99) break;
        }
        cursor = cursor.parentElement;
      }
      let out = layers.length
        ? { r: 255, g: 255, b: 255, a: 1 }
        : (parseColor(getComputedStyle(document.body).backgroundColor) || { r: 0, g: 0, b: 0, a: 1 });
      for (let i = layers.length - 1; i >= 0; i -= 1) out = composite(layers[i], out);
      return out;
    };
    const textContrast = (el) => {
      const fg = parseColor(getComputedStyle(el).color);
      const bg = bgFor(el);
      if (!fg) return 0;
      return contrast(fg.a >= 0.99 ? fg : composite(fg, bg), bg);
    };
    const iconFg = parseColor(getComputedStyle(icon).color);
    const iconBg = bgFor(icon);
    const rect = link.getBoundingClientRect();
    return {
      pageOverflow: pageEl.scrollWidth - pageEl.clientWidth,
      bodyOverflow: host.scrollWidth - host.clientWidth,
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      linkWidth: Math.round(rect.width),
      linkHeight: Math.round(rect.height),
      href: link.getAttribute('href'),
      target: link.getAttribute('target'),
      rel: link.getAttribute('rel'),
      ariaLabel: link.getAttribute('aria-label'),
      text: link.innerText.replace(/\s+/g, ' ').trim(),
      groupText: group.innerText.replace(/\s+/g, ' ').trim(),
      labelContrast: Number(textContrast(label).toFixed(2)),
      summaryContrast: Number(textContrast(summary).toFixed(2)),
      footnoteContrast: Number(textContrast(footnote).toFixed(2)),
      groupLabelContrast: Number(textContrast(group.querySelector('.s-group__label')).toFixed(2)),
      iconContrast: iconFg ? Number(contrast(iconFg.a >= 0.99 ? iconFg : composite(iconFg, iconBg), iconBg).toFixed(2)) : 0,
    };
  });
  check(metrics.pageOverflow <= 1 && metrics.bodyOverflow <= 1 && metrics.docOverflow <= 1,
    `${width}/${theme}/x${scale}: horizontal overflow ${JSON.stringify(metrics)}`);
  check(metrics.linkHeight >= 44 && metrics.linkWidth <= width, `${width}/${theme}/x${scale}: link target geometry`);
  check(metrics.href === OFFICIAL_URL && metrics.target === '_blank' && metrics.rel === 'noopener noreferrer',
    `${width}/${theme}/x${scale}: link attributes`);
  check(/Support OpenHybrid/.test(metrics.ariaLabel || '') && /opens in your browser/.test(metrics.ariaLabel || ''),
    `${width}/${theme}/x${scale}: accessible name`);
  check(/Support OpenHybrid/.test(metrics.groupText) && /Buy me a coffee/.test(metrics.text) && /Ko-fi · optional/.test(metrics.text),
    `${width}/${theme}/x${scale}: support copy`);
  check(/every contribution is appreciated/i.test(metrics.groupText) && /all features remain available to everyone/i.test(metrics.groupText),
    `${width}/${theme}/x${scale}: optional support copy`);
  check(metrics.labelContrast >= 4.5 && metrics.summaryContrast >= 4.5 && metrics.footnoteContrast >= 4.5 && metrics.groupLabelContrast >= 4.5,
    `${width}/${theme}/x${scale}: text contrast ${JSON.stringify(metrics)}`);
  check(metrics.labelContrast >= 4.5 && metrics.summaryContrast >= 4.5 && metrics.footnoteContrast >= 4.5 && metrics.groupLabelContrast >= 4.5,
    `${width}/${theme}/x${scale}: text contrast ${JSON.stringify(metrics)}`);
  check(metrics.iconContrast >= 3, `${width}/${theme}/x${scale}: icon contrast ${metrics.iconContrast}`);
  check(metrics.linkHeight >= 44 && metrics.linkHeight <= 240, `${width}/${theme}/x${scale}: compact link row height ${metrics.linkHeight}`);
  check(errors.length === 0, `${width}/${theme}/x${scale}: page errors ${errors.join(' | ')}`);
  check(koFiRequests.length === 0, `${width}/${theme}/x${scale}: no Ko-fi request before explicit activation`);
  console.log(`${width}px/${theme}/x${scale}:`, JSON.stringify(metrics));
  return { context, page };
}

const scenarios = [
  ['support-390-light', { width: 390, theme: 'light' }],
  ['support-390-studio-dark', { width: 390, theme: 'dark' }],
  ['support-412-dark', { width: 412, theme: 'dark' }],
  ['support-320-light-200', { width: 320, height: 1000, theme: 'light', scale: 2 }],
  ['support-320-dark-200', { width: 320, height: 1000, theme: 'dark', scale: 2 }],
];
try {
  for (const [name, options] of scenarios) {
    const { context, page } = await openAbout(options);
    if (name === 'support-390-light' || name === 'support-390-studio-dark' || name === 'support-412-dark') {
      await page.evaluate(() => {
        const host = document.getElementById('settingsPageHost');
        if (host) host.scrollTop = 0;
      });
      await page.waitForTimeout(140);
      await page.screenshot({ path: path.join(OUT, `${name.replace('support-', 'about-top-')}.png`) });
      await page.evaluate(() => {
        const host = document.getElementById('settingsPageHost');
        const group = document.querySelector('#settingsPageHost a[href="mailto:support@openhybrid.app"]')
          ?.closest('.s-group');
        if (host && group) host.scrollTop = Math.max(0, group.offsetTop - 78);
      });
      await page.waitForTimeout(140);
      await page.screenshot({ path: path.join(OUT, `${name.replace('support-', 'help-')}.png`) });
      await page.evaluate(() => {
        const host = document.getElementById('settingsPageHost');
        const group = document.querySelector('#settingsPageHost a[href="https://ko-fi.com/openhybrid"]')
          ?.closest('.s-group');
        if (host && group) host.scrollTop = Math.max(0, group.offsetTop - 180);
      });
      await page.waitForTimeout(140);
    }
    await page.mouse.move(0, 0);
    await page.waitForTimeout(80);
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log(`captured ${name}.png`);
    if (name === 'support-390-light') {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
      await page.locator('#settingsPageHost [data-copy-email="support@openhybrid.app"]').click();
      await page.waitForTimeout(220);
      const copied = await page.evaluate(async () => {
        let clip = '';
        try { clip = await navigator.clipboard.readText(); } catch { /* clipboard unavailable */ }
        return {
          clip,
          toast: document.getElementById('sysToast')?.textContent?.trim() || '',
        };
      });
      check(copied.toast === 'support@openhybrid.app copied', `copy-email toast (${copied.toast})`);
      check(copied.clip === 'support@openhybrid.app', `copy-email clipboard (${copied.clip})`);
      const mailto = await page.evaluate(() => ({
        support: document.querySelector('#settingsPageHost a[href="mailto:support@openhybrid.app"]')?.getAttribute('aria-label') || '',
        security: document.querySelector('#settingsPageHost a[href="mailto:security@openhybrid.app"]')?.getAttribute('aria-label') || '',
      }));
      check(/opens your email app/.test(mailto.support) && /opens your email app/.test(mailto.security),
        'mailto actions name their behaviour');
    }
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  console.error(`Funding support capture FAILED (${failures.length}):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(`Funding support capture passed (${scenarios.length} states) → ${OUT}`);
