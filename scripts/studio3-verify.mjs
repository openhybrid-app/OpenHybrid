// @ts-check
// =============================================================================
// STUDIO 3.0 — Phase A verification
//
//   node scripts/studio3-verify.mjs
//
// Checks the local preview workbench, prototype interactions, keyboard/focus,
// accessible names, 44px touch targets, 7 viewports × 2 themes × 5 screens,
// 200% text reflow, key colour-token contrast and evidence completeness.
// Uses only local assets and synthetic data. Never touches production files.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveChromium } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs/design/studio-3.0');
// Clean checkout: exhaustive captured evidence is not tracked. Regenerate the
// required Phase A baseline/concepts/contact sheets locally before checking.
const evidenceProbe = path.join(DOCS, 'screenshots/baseline/manifest.json');
const contactProbe = path.join(DOCS, 'contact-sheets/contact-dark-390x844.jpg');
if (!existsSync(evidenceProbe) || !existsSync(contactProbe)) {
  console.log('Phase A capture evidence missing in this checkout — regenerating with scripts/studio3-capture.mjs ...');
  const prep = spawnSync(process.execPath, [path.join(ROOT, 'scripts/studio3-capture.mjs')], { cwd: ROOT, stdio: 'inherit', env: process.env });
  if (prep.status !== 0) {
    console.error('Could not regenerate required Phase A baseline evidence.');
    process.exit(prep.status || 1);
  }
}
const VIEWPORTS = [
  { id: '360x800', width: 360, height: 800 },
  { id: '390x844', width: 390, height: 844 },
  { id: '412x915', width: 412, height: 915 },
  { id: '768x1024', width: 768, height: 1024 },
  { id: '1024x768', width: 1024, height: 768 },
  { id: '1440x900', width: 1440, height: 900 },
  { id: '1920x1080', width: 1920, height: 1080 },
];
const SCREENS = ['home', 'train', 'active', 'progress', 'plans'];
const CONCEPTS = ['a', 'b', 'c'];
const THEMES = ['dark', 'light'];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe path');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(body);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`;
const runtime = await resolveChromium({ required: true });
const { chromium, executablePath } = runtime;
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });

const failures = [];
const passes = [];
function check(condition, message) {
  if (condition) passes.push(message);
  else failures.push(message);
}
function section(name, fn) {
  return (async () => {
    const before = failures.length;
    await fn();
    const added = failures.length - before;
    console.log(`${added ? 'FAIL' : 'PASS'}  ${name}${added ? ` (${added} issue${added === 1 ? '' : 's'})` : ''}`);
  })();
}

function parseColor(text) {
  const m = String(text).match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  const hex = String(text).trim().replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(hex)) return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  if (/^[0-9a-f]{3}$/i.test(hex)) return hex.split('').map((c) => parseInt(c + c, 16));
  return null;
}
function luminance([r, g, b]) {
  const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a, b) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const CONTRAST_PAIRS = {
  a: [
    ['--s3-ink', '--s3-bg'], ['--s3-ink', '--s3-surface'], ['--s3-muted', '--s3-bg'], ['--s3-muted', '--s3-surface'],
    ['--s3-action-ink', '--s3-action'], ['--s3-accent', '--s3-bg'], ['--s3-good', '--s3-bg'], ['--s3-bad', '--s3-bg'],
  ],
  b: [
    ['--b-ink', '--b-bg'], ['--b-ink', '--b-panel'], ['--b-ink', '--b-panel-2'], ['--b-muted', '--b-bg'], ['--b-muted', '--b-panel'], ['--b-muted', '--b-panel-2'],
    ['--b-action-ink', '--b-action'], ['--b-cyan', '--b-panel'], ['--b-green', '--b-panel'], ['--b-violet', '--b-panel'], ['--b-amber', '--b-panel'], ['--b-pink', '--b-panel'],
  ],
  c: [
    ['--c-ink', '--c-bg'], ['--c-ink', '--c-surface'], ['--c-ink', '--c-surface-2'], ['--c-muted', '--c-bg'], ['--c-muted', '--c-surface'], ['--c-muted', '--c-surface-2'],
    ['--c-action-ink', '--c-action'], ['--c-brass', '--c-bg'], ['--c-brass', '--c-surface'], ['--c-mint', '--c-surface'], ['--c-mint', '--c-surface-2'], ['--c-warn', '--c-surface'],
  ],
};

try {
  // ── 1. Preview workbench ─────────────────────────────────────────────────
  await section('preview workbench (concept / screen / theme / size controls, baseline capture)', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${BASE}/prototype/studio3/index.html`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__studio3Ready === true);
    await page.locator('[data-screen-opt="progress"]').click();
    await page.locator('[data-concept-opt="c"]').click();
    await page.locator('[data-theme-opt="light"]').click();
    await page.locator('[data-size-opt="1440x900"]').click();
    await page.waitForTimeout(60);
    const state = await page.evaluate(() => window.__studio3.state);
    check(state.concept === 'c' && state.screen === 'progress' && state.theme === 'light' && state.vp === '1440x900', 'workbench controls update preview state');
    check(await page.locator('#prototypeMount .s3-concept-c[data-theme="light"]').count() === 1, 'light theme class applied to concept C app');
    check(await page.locator('#canvasLink').getAttribute('href').then((href) => href?.includes('embed=1')), 'Open canvas link builds an embed URL');
    await page.locator('[data-concept-opt="baseline"]').click();
    await page.waitForTimeout(250);
    const loaded = await page.evaluate(() => {
      const img = document.querySelector('#prototypeMount img');
      return img ? { complete: img.complete, width: img.naturalWidth, src: img.getAttribute('src') } : null;
    });
    check(!!loaded && loaded.complete && loaded.width > 0 && loaded.src.includes('/screenshots/baseline/light/progress-1440x900.png'), 'baseline option loads captured 0.39.0 screenshot');
    check(errors.length === 0, `workbench has no page errors (${errors.join('; ')})`);
    await page.close();

    const narrow = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await narrow.goto(`${BASE}/prototype/studio3/index.html`, { waitUntil: 'load' });
    await narrow.waitForFunction(() => window.__studio3Ready === true);
    const narrowOverflow = await narrow.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(narrowOverflow <= 1, `preview workbench reflows at 390px without horizontal overflow (${narrowOverflow}px)`);
    await narrow.close();
  });

  // ── 2. Prototype interactions ─────────────────────────────────────────────
  await section('prototype interactions (start, log sets, RIR, rest, period/metric, calendar, sheets, empty state)', async () => {
    for (const concept of CONCEPTS) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const open = async (screen) => {
        await page.goto(`${BASE}/prototype/studio3/index.html?embed=1&concept=${concept}&screen=${screen}&theme=dark&vp=390x844`, { waitUntil: 'load' });
        await page.waitForFunction(() => window.__studio3Ready === true);
      };
      const sel = (name) => `[data-${concept}-${name}]`;
      const attr = (name, value) => `[data-${concept}-${name}="${value}"]`;

      await open('home');
      await page.locator('[data-nav="active"]').first().click();
      check(await page.locator('.s3-app').getAttribute('data-screen') === 'active', `${concept}: Start workout navigates to Active`);
      const logSel = sel('log');
      check((await page.locator(logSel).innerText()).toLowerCase().includes('set 2'), `${concept}: active logger starts at set 2`);
      await page.locator(logSel).click();
      await page.waitForTimeout(45);
      check((await page.locator(logSel).innerText()).toLowerCase().includes('set 3'), `${concept}: logging a set advances to set 3`);
      const restBox = concept === 'a' ? '.a-rest' : concept === 'b' ? '.b-rest' : '.c-rest-card';
      check(await page.locator(restBox).isVisible(), `${concept}: rest timer visible after logging`);
      await page.locator(sel('rest-skip')).click();
      await page.waitForTimeout(35);
      check(!(await page.locator(restBox).isVisible()), `${concept}: Skip rest hides rest timer`);
      await page.locator(attr('rir', '3')).click();
      check(await page.locator(attr('rir', '3')).getAttribute('aria-pressed') === 'true', `${concept}: RIR selection updates`);
      await page.locator('details summary').first().click();
      check(await page.locator('details').first().evaluate((el) => el.open), `${concept}: coach notes & cues expand`);
      await page.locator(attr('ex', '1')).click();
      await page.waitForTimeout(35);
      const h1 = (await page.locator(concept === 'a' ? '.a-logger h1' : concept === 'b' ? '.b-log-card h1' : '.c-ex-head h1').innerText()).toLowerCase();
      check(h1.includes('row'), `${concept}: exercise tab switches to Barbell Row`);

      await open('progress');
      await page.locator(attr('period', '12W')).click();
      await page.waitForTimeout(35);
      check(await page.locator(attr('period', '12W')).getAttribute('aria-pressed') === 'true', `${concept}: Progress period filter updates`);
      if (concept === 'a') {
        await page.locator('[data-a-metric="running"]').click();
        check((await page.locator('.a-progress-hero').innerText()).toLowerCase().includes('weekly running distance'), 'a: Progress metric filter updates chart');
        check((await page.locator('.a-conditioning').innerText()).toLowerCase().includes('conditioning sessions logged'), 'a: empty conditioning copy is explicit');
      } else {
        const empty = concept === 'b' ? '.b-empty' : '.c-empty-card';
        await page.locator(attr('metric', 'conditioning')).click();
        await page.waitForTimeout(35);
        check(await page.locator(empty).isVisible(), `${concept}: Conditioning shows an honest empty state`);
        check((await page.locator(empty).innerText()).toLowerCase().includes('no conditioning'), `${concept}: empty state explains no invented data`);
        await page.locator(attr('metric', 'strength')).last().click();
        await page.waitForTimeout(35);
        check(await page.locator(concept === 'b' ? '.b-chart' : '.c-chart').isVisible(), `${concept}: returning to Strength restores chart`);
      }

      await open('plans');
      await page.locator(attr('cal-view', 'month')).first().click();
      await page.waitForTimeout(35);
      const monthSel = concept === 'a' ? '.a-month-grid' : concept === 'b' ? '.b-monthgrid' : '.c-month-grid';
      check(await page.locator(monthSel).isVisible(), `${concept}: Plans month view toggles`);
      const detailSel = concept === 'a' ? '.a-day-detail' : concept === 'b' ? '.b-daycard' : '.c-selected-card';
      await page.locator(`.${concept === 'a' ? 'a' : concept === 'b' ? 'b' : 'c'}-monthcell[data-${concept}-day="2026-12-03"]`).click();
      await page.waitForTimeout(35);
      check((await page.locator(detailSel).innerText()).toLowerCase().includes('push + easy run'), `${concept}: selecting a calendar day updates session detail`);
      await page.locator(sel('adjust')).focus();
      await page.keyboard.press('Enter');
      await page.waitForTimeout(35);
      check(await page.locator('.s3-sheet').isVisible(), `${concept}: schedule sheet opens from keyboard`);
      await page.locator(attr('sched', 'friday')).click();
      await page.waitForTimeout(45);
      check((await page.locator(detailSel).innerText()).toLowerCase().includes('long run'), `${concept}: rescheduling moves the long run to Friday`);
      check(await page.locator('.s3-sheet').count() === 0, `${concept}: schedule sheet closes after choosing`);
      await page.locator(sel('edit')).click();
      await page.waitForTimeout(35);
      await page.locator(attr('edit-cycle', 'duration')).click();
      await page.keyboard.press('Escape');
      await page.waitForTimeout(35);
      check(await page.locator('.s3-sheet').count() === 0, `${concept}: Escape closes the edit sheet`);
      check(await page.evaluate((s) => document.activeElement?.matches(s), sel('edit')), `${concept}: focus returns to Edit plan after sheet closes`);
      await page.locator(sel('edit')).click();
      await page.waitForTimeout(35);
      await page.locator(sel('edit-save')).click();
      await page.waitForTimeout(45);
      check(await page.locator('.s3-toast').count() > 0, `${concept}: edit save shows status toast`);

      await open('train');
      await page.locator(attr('routine', 'lower')).click();
      await page.waitForTimeout(35);
      const detailText = concept === 'a'
        ? await page.locator('#a-routine-detail-title').innerText()
        : concept === 'b'
          ? await page.locator('#b-preview-title').innerText()
          : await page.locator('.c-routine-detail').innerText();
      check(detailText.toLowerCase().includes('lower strength'), `${concept}: routine selection updates exercise preview`);
      await page.locator(attr('routine-start', 'lower')).click();
      await page.waitForTimeout(35);
      check(await page.locator('.s3-sheet').isVisible(), `${concept}: non-Upper routine opens an honest preview sheet`);
      await page.keyboard.press('Escape');
      check(errors.length === 0, `${concept}: no page errors during interactions (${errors.join('; ')})`);
      await page.close();
    }
  });

  // ── 3. Layout, accessible names, touch targets, keyboard focus ───────────
  await section('7 viewports × 2 themes × 5 screens × 3 concepts: overflow, names, 44px targets, h1, focus', async () => {
    const external = [];
    for (const concept of CONCEPTS) {
      for (const theme of THEMES) {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await page.route('**/*', (route) => {
          const requestUrl = new URL(route.request().url());
          if (requestUrl.hostname === '127.0.0.1' || requestUrl.protocol === 'data:' || requestUrl.protocol === 'blob:') return route.continue();
          external.push(requestUrl.href);
          return route.abort();
        });
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        for (const screen of SCREENS) {
          for (const viewport of VIEWPORTS) {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            await page.goto(`${BASE}/prototype/studio3/index.html?embed=1&freeze=1&concept=${concept}&screen=${screen}&theme=${theme}&vp=${viewport.id}`, { waitUntil: 'load' });
            await page.waitForFunction(() => window.__studio3Ready === true);
            const report = await page.evaluate(() => {
              const app = document.querySelector('.s3-app');
              if (!app) return { missing: true };
              const sc = app.querySelector(':scope > .a-scroll, :scope > .b-scroll, :scope > .c-scroll');
              const isVisible = (el) => {
                const r = el.getBoundingClientRect();
                if (r.width < 1 || r.height < 1) return false;
                for (let node = el; node && node !== app; node = node.parentElement) {
                  const cs = getComputedStyle(node);
                  if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) <= 0.05) return false;
                }
                return true;
              };
              const controls = [...app.querySelectorAll('button, a[href], input, select, textarea, summary, [role="button"]')].filter(isVisible);
              const small = controls.filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width < 43.5 || r.height < 43.5;
              }).map((el) => `${el.tagName}.${String(el.className).slice(0, 28)}:${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
              const unnamed = controls.filter((el) => {
                const label = (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.textContent || el.getAttribute('title') || '').trim();
                if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') {
                  return !(label || (el.id && app.querySelector(`label[for="${CSS.escape(el.id)}"]`)) || el.closest('label'));
                }
                return !label;
              }).map((el) => `${el.tagName}.${String(el.className).slice(0, 24)}`);
              return {
                overflowX: sc ? Math.max(0, sc.scrollWidth - sc.clientWidth) : -1,
                docOverflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
                small,
                unnamed,
                h1: [...app.querySelectorAll('h1')].filter(isVisible).length,
              };
            });
            const tag = `${concept} ${theme} ${screen} ${viewport.id}`;
            if (report.missing) { failures.push(`${tag}: missing app`); continue; }
            if (report.overflowX > 1) failures.push(`${tag}: surface overflowX ${report.overflowX}px`);
            if (report.docOverflow > 1) failures.push(`${tag}: document overflow ${report.docOverflow}px`);
            if (report.small.length) failures.push(`${tag}: sub-44px targets ${report.small.join(', ')}`);
            if (report.unnamed.length) failures.push(`${tag}: unnamed controls ${report.unnamed.join(', ')}`);
            if (report.h1 !== 1) failures.push(`${tag}: expected one visible h1, found ${report.h1}`);
          }
        }
        if (errors.length) failures.push(`${concept} ${theme}: page errors ${errors.join('; ')}`);
        await page.close();
      }
    }
    check(external.length === 0, `prototypes make no external network requests (${external.slice(0, 3).join(', ')})`);
    for (const concept of CONCEPTS) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await page.goto(`${BASE}/prototype/studio3/index.html?embed=1&freeze=1&concept=${concept}&screen=home&theme=dark&vp=390x844`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__studio3Ready === true);
      await page.keyboard.press('Tab');
      const focus = await page.evaluate(() => {
        const el = document.activeElement;
        const cs = el ? getComputedStyle(el) : null;
        return { inside: !!el?.closest('.s3-app'), tag: el?.tagName, outlineStyle: cs?.outlineStyle, outlineWidth: cs?.outlineWidth };
      });
      check(focus.inside && focus.outlineStyle !== 'none' && parseFloat(focus.outlineWidth || '0') >= 2, `${concept}: keyboard Tab lands on a visible focus ring`);
      await page.close();
    }
  });

  // ── 4. 200% text scaling at 390 × 844 ────────────────────────────────────
  await section('200% root text at 390×844 (no horizontal overflow, no clipped labels)', async () => {
    for (const concept of CONCEPTS) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      for (const screen of SCREENS) {
        await page.goto(`${BASE}/prototype/studio3/index.html?embed=1&freeze=1&concept=${concept}&screen=${screen}&theme=dark&vp=390x844`, { waitUntil: 'load' });
        await page.waitForFunction(() => window.__studio3Ready === true);
        await page.addStyleTag({ content: 'html { font-size: 32px !important; }' });
        await page.waitForTimeout(30);
        const result = await page.evaluate(() => {
          const app = document.querySelector('.s3-app');
          const sc = app.querySelector(':scope > .a-scroll, :scope > .b-scroll, :scope > .c-scroll');
          const clipped = [...app.querySelectorAll('button, h1, h2, h3, p, dd, strong, span, a, summary')].filter((el) => {
            if (el.closest('.a-sr, .b-sr, .c-sr')) return false;
            if (el.closest('.a-activebar__title, .b-activebar__title, .c-activebar__title')) return false;
            const cs = getComputedStyle(el);
            if (!(cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis')) return false;
            return el.scrollWidth > el.clientWidth + 1;
          }).length;
          return {
            overflowX: sc ? Math.max(0, sc.scrollWidth - sc.clientWidth) : -1,
            docOverflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
            clipped,
          };
        });
        if (result.overflowX > 1 || result.docOverflow > 1 || result.clipped > 0) {
          failures.push(`${concept} ${screen}: 200% text overflowX ${result.overflowX}, doc ${result.docOverflow}, clipped ${result.clipped}`);
        }
      }
      await page.close();
    }
  });

  // ── 5. Contrast of key design tokens ─────────────────────────────────────
  await section('key text/background token contrast (WCAG 2.2 AA, ≥4.5:1 normal text)', async () => {
    for (const concept of CONCEPTS) {
      for (const theme of THEMES) {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await page.goto(`${BASE}/prototype/studio3/index.html?embed=1&freeze=1&concept=${concept}&screen=home&theme=${theme}&vp=390x844`, { waitUntil: 'load' });
        await page.waitForFunction(() => window.__studio3Ready === true);
        const tokens = await page.evaluate((pairs) => {
          const app = document.querySelector('.s3-app');
          const resolve = (name) => {
            const el = document.createElement('span');
            el.style.cssText = `position:absolute;visibility:hidden;color:var(${name});`;
            app.appendChild(el);
            const value = getComputedStyle(el).color;
            el.remove();
            return value;
          };
          const names = [...new Set(pairs.flat())];
          const out = {};
          for (const name of names) out[name] = resolve(name);
          return out;
        }, CONTRAST_PAIRS[concept]);
        for (const [fgName, bgName] of CONTRAST_PAIRS[concept]) {
          const fg = parseColor(tokens[fgName]), bg = parseColor(tokens[bgName]);
          if (!fg || !bg) { failures.push(`${concept} ${theme}: cannot parse ${fgName}/${bgName}`); continue; }
          const ratio = contrast(fg, bg);
          if (ratio < 4.5) failures.push(`${concept} ${theme}: ${fgName} on ${bgName} contrast ${ratio.toFixed(2)}:1 < 4.5:1`);
        }
        await page.close();
      }
    }
  });

  // ── 6. Evidence completeness ──────────────────────────────────────────────
  await section('evidence completeness (manifests + all required contact sheets)', async () => {
    const sheets = [
      ...THEMES.flatMap((theme) => VIEWPORTS.map((viewport) => `contact-${theme}-${viewport.id}.jpg`)),
      'all-screens-dark-390x844.jpg', 'all-screens-light-390x844.jpg',
      'all-screens-dark-1440x900.jpg', 'all-screens-light-1440x900.jpg',
    ];
    for (const file of sheets) {
      const info = await stat(path.join(DOCS, 'contact-sheets', file)).catch(() => null);
      check(!!info && info.size > 10000, `contact sheet present: ${file}`);
    }
    for (const theme of THEMES) for (const screen of SCREENS) for (const viewport of VIEWPORTS) {
      const info = await stat(path.join(DOCS, 'screenshots/baseline', theme, `${screen}-${viewport.id}.png`)).catch(() => null);
      if (!info || info.size === 0) failures.push(`missing baseline capture ${theme} ${screen} ${viewport.id}`);
    }
    for (const concept of CONCEPTS) for (const theme of THEMES) for (const viewport of VIEWPORTS) {
      for (const screen of ['home', 'active', 'progress']) {
        const info = await stat(path.join(DOCS, 'screenshots/after', concept, theme, `${screen}-${viewport.id}.png`)).catch(() => null);
        if (!info || info.size === 0) failures.push(`missing after capture ${concept} ${theme} ${screen} ${viewport.id}`);
      }
    }
    const baselineManifest = JSON.parse(await readFile(path.join(DOCS, 'screenshots/baseline/manifest.json'), 'utf8'));
    const afterManifest = JSON.parse(await readFile(path.join(DOCS, 'screenshots/after/manifest.json'), 'utf8'));
    check(baselineManifest.scenes.length === 70 && baselineManifest.failures.length === 0, 'baseline manifest records 70 clean captures');
    check(afterManifest.scenes.length === 150 && afterManifest.scenes.every((s) => s.pageErrors.length === 0), 'after manifest records 150 clean captures');
  });
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

console.log(`\nPassed checks: ${passes.length}`);
if (failures.length) {
  console.error(`Failures: ${failures.length}`);
  for (const failure of failures) console.error(`  ✗ ${failure}`);
  process.exitCode = 1;
} else {
  console.log('All Studio 3.0 Phase A verification checks passed.');
}
