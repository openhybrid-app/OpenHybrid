// =============================================================================
// V1 STUDIO PRIMITIVES CAPTURE — documentation aid, not a product check.
//
//   node scripts/v1-foundations-capture.mjs --out=docs/screenshots/v1-studio-foundations/before
//
// Renders the shared primitives in the real app with the deterministic
// synthetic athlete, at 320/390/412 in Light and Studio dark, plus 320/390 at
// 200% text. It also writes computed-styles.json so the before/after diff is
// measured rather than eyeballed. It never touches a real athlete's storage.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import {
  buildSyntheticAthleteState,
  SYNTHETIC_STORAGE_KEY,
  SYNTHETIC_CLOCK_MS,
} from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.find((arg) => arg.startsWith('--out='));
const OUT = path.resolve(ROOT, outArg ? outArg.slice('--out='.length) : 'docs/screenshots/v1-studio-foundations/capture');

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
  console.error('v1 capture: no Chromium available');
  process.exit(1);
}
const { chromium, executablePath } = runtime;

const MODES = [
  { theme: 'light', width: 320, scale: 1 },
  { theme: 'light', width: 390, scale: 1 },
  { theme: 'light', width: 412, scale: 1 },
  { theme: 'dark', width: 320, scale: 1 },
  { theme: 'dark', width: 390, scale: 1 },
  { theme: 'dark', width: 412, scale: 1 },
  { theme: 'light', width: 320, scale: 2 },
  { theme: 'light', width: 390, scale: 2 },
  { theme: 'dark', width: 320, scale: 2 },
  { theme: 'dark', width: 390, scale: 2 },
];

/** Runs in the page: resolved primitives for one screen. */
function readPrimitives() {
  const style = (el, props = []) => {
    if (!el) return null;
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return {
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      ...Object.fromEntries(props.map((prop) => [prop, cs.getPropertyValue(prop).trim()])),
    };
  };
  const visible = (selector) => [...document.querySelectorAll(selector)].find((el) => {
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    if (el.closest('[inert], [aria-hidden="true"]')) return false;
    for (let node = el; node; node = node.parentElement) {
      const cs = getComputedStyle(node);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    }
    return true;
  });
  const token = (name) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${name})`;
    document.body.appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  };
  const divider = (() => {
    const row = document.querySelector('.s-row + .s-row');
    if (!row) return null;
    const cs = getComputedStyle(row, '::before');
    return { background: cs.backgroundColor, height: cs.height, left: cs.left, right: cs.right };
  })();
  return {
    tokens: {
      'focus-ring': token('--focus-ring'),
      'action-fill': token('--action-fill'),
      'action-ink': token('--action-ink'),
      'warning-text': token('--warning-text'),
      'danger-text': token('--danger-text'),
      divider: token('--divider'),
      'surface-1': token('--surface-1'),
    },
    heading: style(visible('.today-card__title, .tl-title, .hub-title, .plans-home__title, .s-page__title, .activity-history-hero h2'), [
      'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-transform', 'color',
    ]),
    primary: style(visible('.today-card__primary, .tl-today__primary'), [
      'font-size', 'font-weight', 'letter-spacing', 'text-transform', 'background-color', 'color', 'border-radius', 'min-height',
    ]),
    actionBlock: style(visible('#startWorkoutBtn, .btn-action-block.btn-blue, .today-card__primary'), [
      'font-size', 'font-weight', 'letter-spacing', 'text-transform', 'background-color', 'color', 'border-radius', 'min-height', 'padding-top', 'padding-bottom',
    ]),
    row: style(document.querySelector('.s-row'), ['min-height', 'padding', 'font-size', 'border-radius']),
    rowLabel: style(document.querySelector('.s-row__label'), ['font-size', 'font-weight', 'line-height', 'color']),
    rowValue: style(document.querySelector('.s-row__value'), ['font-size', 'font-weight', 'color']),
    groupLabel: style(document.querySelector('.s-group__label'), ['font-size', 'font-weight', 'letter-spacing', 'text-transform', 'color']),
    pageTitle: style(document.querySelector('.s-page__title'), ['font-size', 'font-weight', 'letter-spacing', 'color']),
    search: style(document.querySelector('.s-search input'), ['font-size', 'min-height', 'background-color', 'border-radius', 'color']),
    chip: style(document.querySelector('.s-segmented__chip'), ['font-size', 'font-weight', 'min-height', 'border-radius', 'color']),
    selectedChip: style(document.querySelector('.s-segmented__chip.is-selected'), ['font-size', 'font-weight', 'min-height', 'background-color', 'border-color', 'color']),
    switchTrack: style(document.querySelector('.s-switch__track'), ['width', 'height', 'border-radius', 'background-color']),
    divider,
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
}

const dismissStartup = async (page) => {
  await page.evaluate(() => window.scrollTo(0, 0));
  // The synthetic fixture earns a score milestone; it is a modal, so dismiss
  // it before measuring a screen (and before the week-advance prompt).
  await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelector('.celebration-overlay')?.click());
  await page.waitForTimeout(350);
  await page.locator('button', { hasText: 'NOT YET' }).click({ timeout: 500 }).catch(() => {});
  await page.waitForTimeout(250);
};

const shot = async (page, name) => {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  return page.evaluate(readPrimitives);
};

const nav = async (page, target, ready) => {
  await page.evaluate((t) => document.querySelector(`.nav-item[data-target="${t}"]`)?.click(), target);
  await page.waitForSelector(ready, { timeout: 15000 });
  await page.waitForTimeout(350);
};

const focusStyle = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  el.focus();
  const cs = getComputedStyle(el);
  return {
    matchesFocusVisible: el.matches(':focus-visible'),
    outline: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor}`,
    offset: cs.outlineOffset,
  };
}, selector);

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const evidence = [];

try {
  for (const mode of MODES) {
    const state = buildSyntheticAthleteState({ theme: mode.theme, palette: 'midnight' });
    const context = await createBrowserContext(browser, {
      viewport: { width: mode.width, height: 844 },
      colorScheme: mode.theme,
    });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForSelector('#view-home.active', { timeout: 15000 });
    await dismissStartup(page);
    if (mode.scale === 2) {
      await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
      await page.waitForTimeout(250);
    }

    const suffix = `${mode.theme}-${mode.width}${mode.scale === 2 ? '-200' : ''}`;
    const record = { ...mode, screens: {}, errors };
    record.screens.home = await shot(page, `home-${suffix}`);

    await page.evaluate(() => document.querySelector('[data-action="open-activities"]')?.click());
    await page.waitForSelector('#activitiesScreen:not([inert])', { timeout: 5000 });
    await page.waitForTimeout(350);
    record.screens.history = await shot(page, `history-${suffix}`);
    await page.click('#activitiesBack');
    await page.waitForFunction(() => document.getElementById('activitiesScreen')?.hasAttribute('inert'));
    await page.waitForTimeout(200);

    // A real modal with the shared filled action and numeric inputs.
    await page.evaluate(() => document.querySelector('[data-action="open-bw-sheet"]')?.click());
    await page.waitForSelector('#bwSheet.active', { timeout: 5000 });
    await page.waitForTimeout(250);
    record.screens.bwSheet = await shot(page, `bw-sheet-${suffix}`);
    await page.click('#bwSheet .sheet-close-btn');
    await page.waitForFunction(() => !document.getElementById('bwSheet')?.classList.contains('active'));

    await nav(page, 'workout', '#view-workout.active');
    record.screens.train = await shot(page, `train-${suffix}`);

    await nav(page, 'home', '#view-home.active');
    await page.click('#homeSettingsBtn');
    await page.waitForSelector('#settingsOverlay.active', { timeout: 15000 });
    await page.waitForSelector('#settingsPageHost .s-home', { timeout: 15000 });
    await page.waitForTimeout(300);
    record.screens.settings = await shot(page, `settings-${suffix}`);

    await page.keyboard.press('Tab');
    record.focusRow = await focusStyle(page, '#settingsPageHost .s-row--nav');
    if (mode.width === 390 && mode.scale === 1) {
      record.screens.settingsFocus = await shot(page, `settings-focus-${suffix}`);
    }

    // Reminders carries the real disabled-row warning treatment.
    await page.locator('#settingsPageHost [data-action="open-settings-category"][data-context="notifications"]').first().click();
    await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="training.reminders"]', { timeout: 15000 });
    await page.locator('#settingsPageHost [data-action="open-settings-page"][data-context="training.reminders"]').first().click();
    await page.waitForSelector('#settingsPageHost .s-page', { timeout: 15000 });
    await page.waitForTimeout(250);
    record.screens.reminders = await shot(page, `settings-reminders-${suffix}`);
    await page.click('#settingsPageHost .s-back');
    await page.waitForFunction(() => document.querySelector('#settingsPageHost .s-page__title')?.textContent?.trim() === 'Notifications & integrations', null, { timeout: 15000 });
    await page.click('#settingsPageHost .s-back');
    await page.waitForSelector('#settingsPageHost .s-home', { timeout: 15000 });
    await page.waitForTimeout(200);

    await page.locator('#settingsPageHost [data-action="open-settings-category"][data-context="athlete"]').first().click();
    await page.waitForSelector('#settingsPageHost [data-action="open-settings-profile"]', { timeout: 15000 });
    await page.locator('#settingsPageHost [data-action="open-settings-profile"]').first().click();
    await page.waitForSelector('#settingsProfilePanel.active', { timeout: 15000 });
    await page.waitForTimeout(250);
    record.screens.profile = await shot(page, `profile-${suffix}`);
    await page.click('#settingsProfilePanel [data-action="back-to-settings"]');
    await page.waitForFunction(() => document.querySelector('#settingsPageHost .s-page__title')?.textContent?.trim() === 'Athlete', null, { timeout: 15000 });
    await page.waitForTimeout(200);
    await page.click('#settingsPageHost .s-back');
    await page.waitForSelector('#settingsPageHost .s-home', { timeout: 15000 });

    await page.locator('#settingsPageHost [data-action="open-settings-category"][data-context="personalisation"]').first().click();
    await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="once.look"]', { timeout: 15000 });
    await page.locator('#settingsPageHost [data-action="open-settings-page"][data-context="once.look"]').first().click();
    await page.waitForSelector('#settingsPageHost .s-page', { timeout: 15000 });
    await page.waitForTimeout(250);
    record.screens.look = await shot(page, `settings-look-${suffix}`);
    await page.keyboard.press('Tab');
    record.focusChip = await focusStyle(page, '#settingsPageHost .s-segmented__chip');
    if (mode.width === 390 && mode.scale === 1) {
      record.screens.lookFocus = await shot(page, `settings-look-focus-${suffix}`);
    }
    evidence.push(record);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

await writeFile(path.join(OUT, 'computed-styles.json'), `${JSON.stringify(evidence)}\n`);
console.log(`V1 capture written to ${OUT}`);
