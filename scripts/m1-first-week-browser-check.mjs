// =============================================================================
// M1.4 FIRST-WEEK WORKLOAD/READINESS BASELINE BROWSER CHECK + CAPTURES
//
// Real Chromium against the staged production allowlist with the fictional
// readiness-review profiles:
//   • Profile F (one first-week session): no overtraining warning, calm
//     "Building your baseline" Home/Readiness/Recovery states with no 15/100,
//     zero horizontal overflow at 320/390/412 and 200% text in Light/Studio.
//   • Profile C (4-week baseline + heavy week): escalation + evidence + ack.
//   • Profile D/E/G behaviours remain honest and non-alarming.
// Writes screenshots to docs/screenshots/m1-data-safety/first-week/.
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { stageWebRoot } from './stage-web-root.mjs';
import {
  buildProfileState, profileClockMs, STORAGE_KEY, TIMEZONE,
} from '../docs/design/v1-readiness/tools/review-fixtures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'docs/screenshots/m1-data-safety/first-week');
await mkdir(SHOTS, { recursive: true });
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.md': 'text/plain',
};
const stageDir = await mkdtemp(path.join(tmpdir(), 'openhybrid-m1-first-week-'));
const WEB_ROOT = stageWebRoot(stageDir);
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(WEB_ROOT, rel);
    if (!file.startsWith(`${WEB_ROOT}${path.sep}`) && file !== path.join(WEB_ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ headless: true, executablePath });
const failures = [];
let generated = 0;
const ok = (condition, label, detail = '') => {
  if (condition) console.log(`  ok · ${label}${detail ? ` (${detail})` : ''}`);
  else { failures.push(label); console.error(`FAIL: ${label}${detail ? ` (${detail})` : ''}`); }
};

async function openProfile(profile, { width = 390, height = 844, light = false, zoom = false } = {}) {
  const theme = light ? 'light' : 'dark';
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, deviceScaleFactor: 1, timezoneId: TIMEZONE,
    colorScheme: theme, reducedMotion: 'reduce',
  });
  const state = buildProfileState(profile, { theme });
  await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, profileClockMs(profile));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(ORIGIN, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.querySelector('#homeTodayCard'), null, { timeout: 30000 });
  await page.waitForTimeout(250);
  await page.evaluate(() => {
    document.querySelector('.celebration-overlay')?.click();
    const notYet = [...document.querySelectorAll('button')].find((button) => /NOT YET/i.test(button.textContent || ''));
    if (notYet) notYet.click();
  });
  if (zoom) {
    await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
    await page.waitForTimeout(180);
  }
  return { context, page, errors, theme };
}

async function screenshot(page, name) {
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(SHOTS, name) });
  generated += 1;
  console.log(`  captured docs/screenshots/m1-data-safety/first-week/${name}`);
}

async function overflowOf(page) {
  return page.evaluate(() => Math.max(
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
    document.body.scrollWidth - document.body.clientWidth,
  ));
}

async function openProgress(page) {
  await page.locator('.bottom-nav .nav-item[data-target="analytics"]').first().click();
  await page.waitForSelector('#analytics-hub.active [data-band="readiness"]', { timeout: 15000 });
  await page.waitForTimeout(250);
  await page.evaluate(() => document.getElementById('band-readiness')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(120);
}

async function openRecovery(page, { stats = false } = {}) {
  if (!(await page.locator('#analytics-recovery.active').count())) {
    await page.locator('#analytics-hub [data-band="readiness"] .pg-band__head--detail').click();
    await page.waitForSelector('#analytics-recovery.active', { timeout: 10000 });
    await page.waitForTimeout(250);
  }
  if (stats) {
    const tab = page.locator('#analytics-recovery .an-tab[data-an-tab="stats"]').first();
    if (await tab.count()) {
      await tab.click();
      await page.waitForTimeout(250);
    }
  } else {
    const tab = page.locator('#analytics-recovery .an-tab[data-an-tab="overview"]').first();
    if (await tab.count()) {
      await tab.click();
      await page.waitForTimeout(200);
    }
  }
}

try {
  // ── Profile F: first week, calm baseline across responsive/theme states ────
  for (const spec of [
    { key: '390-dark', width: 390, height: 844, light: false },
    { key: '390-light', width: 390, height: 844, light: true },
    { key: '320-dark-200', width: 320, height: 844, light: false, zoom: true },
    { key: '412-light', width: 412, height: 844, light: true },
    { key: '412-dark', width: 412, height: 844, light: false },
    { key: '320-light', width: 320, height: 844, light: true },
  ]) {
    const { context, page, errors } = await openProfile('F', spec);
    try {
      const home = await page.evaluate(() => {
        const card = document.getElementById('homeOvertrainingCard');
        const readiness = document.querySelector('#homeReadiness .today-card__readiness, #homeRecovery .today-card__readiness');
        return {
          text: document.body.innerText.replace(/\s+/g, ' '),
          overtrainingVisible: !!card && getComputedStyle(card).display !== 'none',
          readinessText: readiness?.innerText?.replace(/\s+/g, ' ').trim() || '',
          readinessAria: readiness?.getAttribute('aria-label') || '',
        };
      });
      ok(!home.overtrainingVisible && !/Overtraining risk/i.test(home.text),
        `F/${spec.key}: no overtraining escalation after one first-week session`);
      ok(/building your baseline/i.test(home.readinessText) && /keep logging your workouts so we can learn your usual training load/i.test(home.readinessText),
        `F/${spec.key}: Today readiness is the calm building-baseline state`, home.readinessText.slice(0, 100));
      ok(!/\/ 100|15\/100|Limited signal/.test(home.readinessText),
        `F/${spec.key}: Today readiness shows no false numeric score`, home.readinessText.slice(0, 80));
      ok(/1 of 4 planned days finished/.test(home.text) && /Weekly performance/.test(home.text) && /Recorded sessions/.test(home.text) && /1 session on 1 day/.test(home.text),
        `F/${spec.key}: honest first-week completion and session metrics remain visible`);
      ok((await overflowOf(page)) <= 1, `F/${spec.key}: Home has no horizontal overflow`);
      await screenshot(page, `home-first-week-${spec.key}.png`);

      await openProgress(page);
      const band = await page.evaluate(() => ({
        text: document.getElementById('band-readiness')?.innerText?.replace(/\s+/g, ' ').trim() || '',
        aria: document.getElementById('band-readiness')?.getAttribute('aria-label') || '',
      }));
      ok(/building your baseline/i.test(band.text) && /keep logging your workouts/i.test(band.text),
        `F/${spec.key}: Progress Readiness band is building baseline`, band.text.slice(0, 110));
      ok(!/\/100|\b15\b/.test(band.text), `F/${spec.key}: Readiness band shows no numeric 15/100`);
      ok((await overflowOf(page)) <= 1, `F/${spec.key}: Progress has no horizontal overflow`);
      await screenshot(page, `progress-readiness-first-week-${spec.key}.png`);

      await openRecovery(page);
      const overview = await page.evaluate(() => ({
        text: document.getElementById('analytics-recovery')?.innerText?.replace(/\s+/g, ' ').trim() || '',
        overflow: Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, document.body.scrollWidth - document.body.clientWidth),
      }));
      ok(/building your (baseline|usual range)/i.test(overview.text) && /keep logging/i.test(overview.text),
        `F/${spec.key}: Recovery uses the same calm building-baseline state`);
      ok(!/15\/100|Overtraining risk|\bACWR\b/.test(overview.text),
        `F/${spec.key}: Recovery Overview has no alarming readiness or load-ratio warning`);
      ok(overview.overflow <= 1, `F/${spec.key}: Recovery Overview has no horizontal overflow`);
      await screenshot(page, `recovery-overview-first-week-${spec.key}.png`);

      ok(errors.length === 0, `F/${spec.key}: no page errors (${errors.join('; ') || 'none'})`);
    } finally {
      await context.close();
    }
  }

  // ── Profile C: genuine 4-week baseline + heavy week still escalates ───────
  {
    const { context, page, errors } = await openProfile('C', { width: 390, height: 844 });
    try {
      const home = await page.evaluate(() => {
        const card = document.getElementById('homeOvertrainingCard');
        return {
          visible: !!card && getComputedStyle(card).display !== 'none',
          text: card?.innerText?.replace(/\s+/g, ' ').trim() || '',
        };
      });
      ok(home.visible && /Overtraining risk/i.test(home.text), 'C: genuine baseline spike still raises the high escalation', home.text.slice(0, 100));
      await page.locator('#homeOvertrainingCard summary').click();
      await page.waitForSelector('#homeOvertrainingDetails[open]');
      await page.waitForTimeout(120);
      const expanded = await page.evaluate(() => ({
        text: document.getElementById('homeOvertrainingCard')?.innerText?.replace(/\s+/g, ' ').trim() || '',
        signals: [...document.querySelectorAll('#homeOvertrainingSignals .ot-signal')].map((el) => el.textContent?.trim()),
        ack: !!document.querySelector('#homeOvertrainingCard [data-action="ack-overtraining"]'),
      }));
      ok(/Training load spiking/i.test(expanded.text) && expanded.signals.some((s) => /spiking/i.test(s || '')),
        'C: expanded escalation names the spiking load evidence');
      ok(expanded.ack, 'C: escalation still requires explicit acknowledgement');
      ok(/isn['’]t a medical diagnosis|not a medical diagnosis/i.test(expanded.text), 'C: copy avoids diagnostic overclaim');
      await screenshot(page, 'home-escalation-first-week-check-390-dark.png');
      ok(errors.length === 0, `C: no page errors (${errors.join('; ') || 'none'})`);
    } finally {
      await context.close();
    }
  }

  // ── D/E/G: existing honest behaviours preserved ───────────────────────────
  {
    const d = await openProfile('D', { width: 390, height: 844 });
    try {
      const home = await d.page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
      ok(/Developing read|Limited signal/.test(home), 'D: sparse recovery data still reads as an early read');
      const card = await d.page.evaluate(() => {
        const c = document.getElementById('homeOvertrainingCard');
        return !!c && getComputedStyle(c).display !== 'none';
      });
      ok(!card, 'D: sparse data does not raise a risk escalation');
      await openProgress(d.page);
      const band = await d.page.locator('#band-readiness').innerText();
      ok(/Developing read/.test(band) && /2 signals/.test(band), 'D: Readiness band keeps Developing read / 2 signals');
    } finally { await d.context.close(); }

    const e = await openProfile('E', { width: 390, height: 844 });
    try {
      const home = await e.page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
      ok(/Ease back into this plan/i.test(home) && /25 days ago/i.test(home), 'E: returning user still gets ease-back guidance and the real gap');
      const card = await e.page.evaluate(() => {
        const c = document.getElementById('homeOvertrainingCard');
        return !!c && getComputedStyle(c).display !== 'none';
      });
      ok(!card, 'E: return after a break does not trigger a high-risk warning');
    } finally { await e.context.close(); }

    const g = await openProfile('G', { width: 390, height: 844 });
    try {
      const home = await g.page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
      ok(/Recorded sessions/.test(home) && /3 sessions on 3 days/.test(home) && /2 of 4 planned days finished/.test(home),
        'G: recorded sessions stay distinct from planned days finished (missed + unscheduled work)');
    } finally { await g.context.close(); }
  }
} finally {
  await browser.close();
  server.close();
  await rm(stageDir, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`\nm1-first-week-browser-check: ${failures.length} failure(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(`\nm1-first-week-browser-check: PASS — ${generated} first-week screenshots inspected/captured, calm baseline and C/D/E/G preserved.`);
