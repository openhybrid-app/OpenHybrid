// Visual evidence capture for the 0.40.1 hotfix (finish hierarchy + notification
// return scroll). Can point at any repository root (for before/after captures).
// Usage: node scripts/hotfix-0.40.1-capture.mjs --root <repo> --out <dir>
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE } from './lib/synthetic-athlete.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const rootArg = args.indexOf('--root');
const outArg = args.indexOf('--out');
const ROOT = rootArg >= 0 && args[rootArg + 1] ? path.resolve(args[rootArg + 1]) : HERE;
const OUT = path.resolve(outArg >= 0 && args[outArg + 1] ? args[outArg + 1] : path.join(HERE, 'docs/hotfix-0.40.1/screenshots'));
mkdirSync(OUT, { recursive: true });

const runtime = await resolveChromium({ required: true });
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;

function stateWithLongWorkout(theme = 'dark') {
  const state = buildSyntheticAthleteState({ theme });
  const week = state.weeks['5'];
  week.liftMeta = week.liftMeta || { mon: {} };
  week.liftMeta.mon = week.liftMeta.mon || {};
  for (const name of ['Incline Dumbbell Press', 'Lateral Raise', 'Cable Triceps Pushdown', 'Dumbbell Lateral Raise']) {
    week.lifts.mon[name] = Array.from({ length: 4 }, () => ({ w: '', r: '' }));
    if (!week.liftOrder.mon.includes(name)) week.liftOrder.mon.push(name);
    week.liftMeta.mon[name] = { origin: 'added' };
  }
  return state;
}

function stateWithFinishableWorkout(theme = 'dark') {
  const state = buildSyntheticAthleteState({ theme });
  const week = state.weeks['5'];
  week.dates.mon = '2026-11-30';
  week.sessionStatus.mon = 'in_progress';
  week.lifts.mon['Barbell Bench Press'] = [5, 5, 4, 4].map((r) => ({ w: '105', r: String(r), c: true, tr: '5', mode: 'reps' }));
  return state;
}

async function openPage(browser, state, { width = 390, height = 844, theme = 'dark', zoom = false } = {}) {
  const context = await createBrowserContext(browser, { viewport: { width, height }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#homeWeekDays [data-home-date]', { state: 'attached', timeout: 30000 });
  if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  return { context, page };
}

async function enterAndStart(page) {
  await page.click('.nav-item[data-target="workout"]');
  await page.waitForSelector('#trainLanding .tl-today');
  await page.locator('#trainLanding .tl-today__primary').first().click();
  await page.waitForSelector('#trainCockpit:not([hidden])');
  await page.waitForSelector('#cockpitExercisesContainer .cockpit-exercise');
  const start = page.locator('#startWorkoutBtn');
  if (await start.isVisible()) await start.click();
  await page.waitForSelector('#cockpitActiveHead:not([hidden])');
  await page.waitForTimeout(200);
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const record = { rootLabel: path.basename(ROOT), captures: [] };
try {
  // Notification return from a 750px scrolled long workout.
  {
    const { context, page } = await openPage(browser, stateWithLongWorkout('dark'), { width: 390, height: 420, theme: 'dark' });
    try {
      await enterAndStart(page);
      const before = await page.evaluate(() => {
        const max = Math.max(0, document.scrollingElement.scrollHeight - window.innerHeight);
        window.scrollTo(0, Math.min(750, max));
        return { y: Math.round(window.scrollY), max: Math.round(max) };
      });
      await page.waitForTimeout(80);
      await page.evaluate(() => window.dispatchEvent(new Event('hybrid:open-workout')));
      await page.waitForTimeout(120);
      const after = await page.evaluate(() => Math.round(window.scrollY));
      const file = path.join(OUT, 'notification-return-750.png');
      await page.screenshot({ path: file, fullPage: false });
      record.captures.push({ kind: 'notification-return', file: path.basename(file), viewport: '390x420', beforeY: before.y, maxScroll: before.max, afterY: after, preserved: before.y === after });
    } finally { await context.close(); }
  }

  // Finish review sheets: Light/Dark mobile and 320 @200%.
  for (const [width, theme, zoom, name] of [[390, 'dark', false, 'finish-screen-dark-390.png'], [390, 'light', false, 'finish-screen-light-390.png'], [320, 'dark', true, 'finish-screen-320-200.png']]) {
    const { context, page } = await openPage(browser, stateWithFinishableWorkout(theme), { width, height: 844, theme, zoom });
    try {
      await enterAndStart(page);
      await page.locator('#cockpitActiveHead [data-action="open-finish-modal"]').click();
      await page.waitForSelector('#summaryModal.active');
      await page.waitForTimeout(250);
      const metrics = await page.evaluate(() => {
        const buttons = [...document.querySelectorAll('#summaryModal .btn-action-block')];
        const style = (el) => el ? { bg: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color } : null;
        const header = document.querySelector('#summaryModal .finish-review__bar')?.getBoundingClientRect();
        const firstName = document.getElementById('summaryWorkoutName')?.textContent || '';
        const volume = document.getElementById('summaryVolume')?.textContent || '';
        const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
        return { buttons: buttons.map((b) => ({ text: b.textContent.trim(), ...style(b) })), headerBottom: header?.bottom, volume, firstName, overflow };
      });
      const file = path.join(OUT, name);
      await page.screenshot({ path: file, fullPage: false });
      record.captures.push({ kind: 'finish-screen', file: name, viewport: `${width}x844`, theme, zoom, ...metrics });
    } finally { await context.close(); }
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
writeFileSync(path.join(OUT, 'capture.json'), `${JSON.stringify(record, null, 2)}\n`);
console.log(JSON.stringify(record, null, 2));
