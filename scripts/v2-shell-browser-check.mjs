// Real-app regression and comparative capture for Cycle 3 V2.
// --root points capture at an extracted baseline; --out saves viewport images.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const option = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const root = path.resolve(option('root') || fileURLToPath(new URL('..', import.meta.url)));
const out = option('out');
const captureOnly = process.argv.includes('--capture-only');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = path.resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    assert(file.startsWith(root + path.sep));
    const bytes = await readFile(file);
    res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream' });
    res.end(bytes);
  } catch {
    res.statusCode = 404;
    res.end();
  }
});
const runtime = await resolveChromium({ required: true });
const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath });
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

async function open({ theme, width, height, scale = 1, hash = '', disabled = false, inset = 0 }) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, colorScheme: theme, reducedMotion: 'reduce', timezoneId: SYNTHETIC_TIMEZONE,
  });
  const state = buildSyntheticAthleteState({ theme, palette: 'midnight' });
  state.settings.reducedMotion = 'reduce';
  if (disabled) state.settings.modules = { ...state.settings.modules, running: false, health: false };
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(base + hash);
  if (!hash) await page.locator('#homePrimaryCta').waitFor({ state: 'attached' });
  await page.waitForFunction(() => !!window._hybridGetProgram);
  // Clear the fictional athlete's startup milestone through its normal UI.
  const celebration = page.locator('.celebration-overlay');
  if (await celebration.isVisible()) {
    const marker = await page.evaluate(() => history.state?.id);
    await celebration.click();
    await celebration.waitFor({ state: 'hidden' });
    if (!captureOnly) await page.waitForFunction((id) => history.state?.id !== id, marker);
  }
  if (scale !== 1) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  if (inset) await page.evaluate((value) => {
    document.documentElement.style.setProperty('--app-safe-top', `${value}px`);
    document.documentElement.style.setProperty('--app-safe-bottom', `${value}px`);
  }, inset);
  return { page, context, errors };
}

const nav = (page, name) => page.getByRole('navigation', { name: 'Main Navigation' }).getByRole('button', { name, exact: true });
const nativeBack = (page) => page.evaluate(() => window.__onAndroidBack());
const focused = (page, selector) => page.waitForFunction((sel) => document.activeElement?.matches(sel), selector);
const isHidden = (page, selector) => page.locator(selector).waitFor({ state: 'hidden' });

async function screenshot(page, name) {
  if (out) await page.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' });
}

async function layout() {
  for (const theme of ['light', 'dark']) {
    const modes = [
      [320, 780, 1, 0], [390, 844, 1, 0], [412, 860, 1, 24],
      [320, 780, 2, 0], [390, 844, 2, 24], [812, 360, 1, 24],
      [1440, 900, 1, 0], [1440, 900, 2, 0],
    ];
    for (const [width, height, scale, inset] of modes) {
      const { page, context, errors } = await open({ theme, width, height, scale, inset });
      try {
        const mode = `${theme}-${width}${scale === 2 ? '-200' : ''}`;
        if ([320, 390, 412, 1440].includes(width)) await screenshot(page, 'home-' + mode);
        if (captureOnly) continue;
        const measure = () => page.locator('.bottom-nav').evaluate((bar) => {
          const rect = bar.getBoundingClientRect();
          const view = document.querySelector('.view-container.active').getBoundingClientRect();
          return {
            x: rect.x, right: rect.right, bottom: rect.bottom, viewX: view.x, viewWidth: view.width,
            contentX: document.querySelector('.view-container.active .v7-session-col')?.getBoundingClientRect().x ?? view.x,
            width: window.innerWidth, height: window.innerHeight,
            scrollWidth: document.documentElement.scrollWidth,
            controls: [...bar.querySelectorAll('button')].map((control) => {
              const box = control.getBoundingClientRect();
              const label = control.lastElementChild.getBoundingClientRect();
              return { width: box.width, height: box.height, left: label.left, right: label.right,
                boxLeft: box.left, boxRight: box.right, current: control.getAttribute('aria-current') };
            }),
          };
        });
        for (const [index, name] of ['Home', 'Train', 'Progress', 'Plans'].entries()) {
          await nav(page, name).press('Enter');
          const geometry = await measure();
          assert.equal(geometry.controls.length, 4, mode);
          assert.equal(geometry.controls[index].current, 'page', mode);
          assert.equal(geometry.controls.filter((control) => control.current).length, 1, mode);
          assert(geometry.controls.every((control) => control.width >= 44 && control.height >= 44
            && control.left >= control.boxLeft && control.right <= control.boxRight), JSON.stringify(geometry));
          assert(geometry.scrollWidth <= geometry.width, mode);
          if (width >= 864) {
            // V7 widens Home and Train into the approved 1256px wrapper with
            // the session lane beside the rail; the other destinations keep the
            // V2 600px single-column shell unchanged.
            if (name === 'Home' || name === 'Train') {
              assert(geometry.viewWidth <= 1256, mode);
              assert(geometry.right <= geometry.contentX && geometry.right <= geometry.viewX + geometry.viewWidth, JSON.stringify(geometry));
              assert(geometry.viewWidth <= Math.max(600, geometry.width - geometry.x), mode);
            } else {
              assert(geometry.right < geometry.viewX && geometry.viewWidth <= 600, mode);
            }
          } else assert(Math.abs(geometry.bottom - (geometry.height - inset)) < 2, mode);
        }
        assert.deepEqual(errors, [], mode);
      } finally {
        await context.close();
      }
    }
  }
}

async function journey() {
  const { page, context, errors } = await open({ theme: 'dark', width: 390, height: 844 });
  try {
    await nav(page, 'Progress').click();
    await page.locator('#analytics-hub [data-pg-range="3m"]').click();
    const review = page.locator('#analytics-hub [data-context="monthly-report"]').first();
    await review.click();
    const row = page.locator('#blockSession-0');
    await row.waitFor({ state: 'attached' });
    await row.evaluate((element) => {
      element.closest('details').open = true;
      window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - 150);
      element.focus({ preventScroll: true });
    });
    const scroll = await page.evaluate(() => window.scrollY);
    assert(scroll > 0);
    const stored = await page.evaluate((key) => localStorage.getItem(key), SYNTHETIC_STORAGE_KEY);
    await row.press('Enter');
    await page.locator('#activitiesScreen[data-view="detail"]').waitFor();
    await screenshot(page, 'exact-history-dark-390');
    if (captureOnly) return;
    await page.goBack();
    await isHidden(page, '#activitiesScreen');
    await focused(page, '#blockSession-0');
    assert(Math.abs(await page.evaluate(() => window.scrollY) - scroll) <= 2);
    assert(await row.evaluate((element) => element.closest('details').open));
    await page.goForward();
    await page.locator('#activitiesScreen[data-view="detail"]').waitFor();
    assert.equal(await nativeBack(page), 'handled');
    await isHidden(page, '#activitiesScreen');
    await focused(page, '#blockSession-0');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), SYNTHETIC_STORAGE_KEY), stored);
    await page.locator('#view-analytics .subview-back-btn').click();
    await page.waitForSelector('#analytics-hub.active [data-pg-range="3m"][aria-pressed="true"]');
    assert(await review.evaluate((element) => element === document.activeElement));

    // One list contains several exact records. Going back to it keeps filter,
    // search, its own scroll container and the exact row.
    await page.locator('#analytics-hub [data-action="open-activities"]').click();
    await page.locator('#activitiesScreen [data-filter="strength"]').click();
    await page.locator('#historySearchInput').fill('bench');
    const listRow = page.locator('#activitiesScreen .activity-history-row').last();
    const id = await listRow.getAttribute('data-activity-id');
    await listRow.click();
    await page.goBack();
    await page.waitForSelector('#activitiesScreen[data-view="list"]');
    assert.equal(await page.locator('#historySearchInput').inputValue(), 'bench');
    assert.equal(await page.locator('#activitiesScreen [data-filter="strength"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-activity-id')), id);
    await page.goBack();
    await isHidden(page, '#activitiesScreen');

    // Network loss after the PWA has installed. The next module lookup and
    // push have to work from the staged application.
    await page.waitForFunction(() => navigator.serviceWorker.controller, undefined, { timeout: 10000 });
    await context.setOffline(true);
    await nav(page, 'Train').click();
    await page.locator('#trainLanding [data-action="open-exercise-library"]').click();
    await page.locator('#exLibSearch').fill('bench');
    const exercise = page.locator('#trainLibraryScreen [data-action="open-exercise-detail"]').first();
    const name = await exercise.getAttribute('data-exname');
    await exercise.click();
    await page.locator('#trainExerciseScreen [data-action="back-to-exercise-library"]').waitFor();
    await page.goBack();
    await page.waitForSelector('#exLibSearch');
    assert.equal(await page.locator('#exLibSearch').inputValue(), 'bench');
    await focused(page, `[data-action="open-exercise-detail"][data-exname="${name}"]`);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function settingsAndWorkout() {
  for (const [hash, disabled, expected] of [
    ['#/settings/workout', false, '#/settings/workout'],
    ['#/settings/integrations', true, '#/settings'],
    ['#/settings/removed/stale', false, '#/settings'],
  ]) {
    const { page, context } = await open({ theme: 'light', width: 390, height: 844, hash, disabled });
    try {
      await page.waitForFunction((value) => location.hash === value, expected);
      if (expected !== '#/settings') {
        await page.goBack();
        await page.waitForFunction(() => location.hash === '#/settings');
      }
      await page.goBack();
      try { await isHidden(page, '#settingsOverlay.active'); }
      catch (error) {
        const observed = await page.evaluate(() => ({ hash: location.hash, historyState: history.state,
          dialogs: [...document.querySelectorAll('[aria-modal="true"]')].map((dialog) => dialog.id || dialog.className) }));
        throw new Error(`Back from ${hash}: ${JSON.stringify(observed)}`, { cause: error });
      }
    } finally {
      await context.close();
    }
  }
  const { page, context, errors } = await open({ theme: 'light', width: 390, height: 844 });
  try {
    await page.locator('#homePrimaryCta').click();
    const rows = page.locator('#trainCockpit .cockpit-exercise:not(.collapsed) .cockpit-set-row');
    const first = rows.first();
    await first.locator('.input-weight-node').fill('60');
    await first.locator('.input-reps-node').fill('8');
    await first.locator('.gym-check').click();
    await rows.nth(1).locator('.input-weight-node').fill('62');
    const snapshot = () => page.evaluate((key) => {
      const state = JSON.parse(localStorage.getItem(key));
      const rest = JSON.parse(localStorage.getItem('hybrid_restTimer_v1'));
      return {
        plan: state.activeProgramId, activation: state.activeActivationId,
        timer: localStorage.getItem('hybrid_workoutSessionKey'), rest: rest?.sessionKey, end: rest?.endsAt,
      };
    }, SYNTHETIC_STORAGE_KEY);
    const original = await snapshot();
    assert(original.rest);
    const settingsButton = page.locator('#trainCockpit [data-action="open-workout-settings"]').filter({ visible: true }).first();
    await settingsButton.click();
    await page.locator('#workoutSettingsSheet[aria-hidden="false"]').waitFor();
    const restSettings = page.locator('#workoutSettingsSheet [data-action="open-settings-page"][data-context="training.timers"]');
    await restSettings.click();
    await page.waitForFunction(() => location.hash === '#/settings/timer-alerts');
    await isHidden(page, '#workoutSettingsSheet');
    assert.equal(await nativeBack(page), 'handled');
    await restSettings.waitFor();
    assert(await restSettings.evaluate((element) => element === document.activeElement));
    await page.goBack();
    await isHidden(page, '#workoutSettingsSheet');
    assert(await settingsButton.evaluate((element) => element === document.activeElement));

    await nav(page, 'Progress').click();
    const resume = page.locator('#shellResume button');
    await resume.waitFor();
    await screenshot(page, 'resume-light-390');
    assert.deepEqual(await snapshot(), original);
    await resume.click();
    assert.equal(await rows.nth(1).locator('.input-weight-node').inputValue(), '62');
    assert.deepEqual(await snapshot(), original);
    assert.equal(await nativeBack(page), 'handled');
    await resume.waitFor();
    assert(await resume.evaluate((element) => element === document.activeElement));
    await nav(page, 'Home').click();
    await page.locator('#view-home [data-action="open-settings"]').first().click();
    await page.locator('#settingsSearch').fill('theme');
    const result = page.locator('#settingsPageHost [data-action="open-settings-result"]').first();
    const key = await result.getAttribute('data-context');
    await result.click();
    await page.locator('#settingsPageHost [data-action="reset-settings-page"]').click();
    await page.locator('.cmodal-overlay[aria-hidden="false"]').waitFor();
    await page.goBack();
    await isHidden(page, '.cmodal-overlay');
    assert(await page.locator('#settingsOverlay').isVisible());
    assert.equal(await nativeBack(page), 'handled');
    await focused(page, `[data-action="open-settings-result"][data-context="${key}"]`);
    assert.equal(await page.locator('#settingsSearch').inputValue(), 'theme');
    assert.deepEqual(await snapshot(), original);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

if (out) await mkdir(out, { recursive: true });
try {
  if (!process.argv.includes('--journey-only')) await layout();
  await journey();
  if (!captureOnly) await settingsAndWorkout();
  console.log(captureOnly ? 'V2 before capture complete.' : 'V2 shell geometry, local offline routes and exact Back passed.');
} finally {
  await browser.close();
  server.close();
}
