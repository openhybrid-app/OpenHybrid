// Real-browser contract for roadmap R11: core controls expose 44px targets,
// the app does not create horizontal page scrolling at supported phone widths
// or 200% text, and semantic secondary-copy tokens meet WCAG AA contrast.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium } from './browser-runtime.mjs';
import { MIDNIGHT_TOKENS, LIGHT_TOKENS } from '../js/theme/tokens.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIDTHS = [320, 360, 390, 412];
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

function rgb(hex) {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((start) => Number.parseInt(value.slice(start, start + 2), 16) / 255);
}
function luminance(hex) {
  const [r, g, b] = rgb(hex).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(foreground, background) {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

for (const [theme, tokens] of [['dark', MIDNIGHT_TOKENS], ['light', LIGHT_TOKENS]]) {
  for (const textName of ['text-2', 'text-3']) {
    for (const surfaceName of ['bg', 'surface-1']) {
      const ratio = contrast(tokens[textName], tokens[surfaceName]);
      check(ratio >= 4.5, `${theme}: ${textName} on ${surfaceName} is ${ratio.toFixed(2)}:1 (needs 4.5:1)`);
    }
  }
}

const runtime = await resolveChromium();
if (!runtime) process.exit(0);
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\//, '');
    const body = await readFile(path.join(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

const state = {
  schemaVersion: 4,
  currentWeek: '1',
  activeProgramId: 'hybrid_engine',
  activeActivationId: 'act_ergonomics',
  onboardingComplete: true,
  // A real body weight, because bodyweight/assisted sets are logged against it.
  // This check used to pass on a hardcoded 75 kg the app substituted whenever it
  // had never been told one — the fabrication that fix removed.
  settings: { sex: 'male', name: 'Ergonomics Athlete', weightUnit: 'kg', distanceUnit: 'km', defaultBodyWeight: 82 },
  weeks: {
    '1': {
      activationId: 'act_ergonomics',
      dates: { mon: '2026-07-13' },
      lifts: { mon: { Squat: [{ c: true, w: '100', r: '5' }] } },
      liftOrder: { mon: ['Squat'] }, liftMeta: { mon: {} },
      gymStats: { mon: { time: '45:00' } }, gymRpe: { mon: '8' }, notes: { mon: '' },
      runSessions: { mon: [
        { sessionId: 'run_erg_a', source: 'gps', localDate: '2026-07-13', startTs: 100, dist: '5', time: '25:00' },
        { sessionId: 'run_erg_b', source: 'manual', localDate: '2026-07-13', startTs: 200, dist: '3', time: '15:00' },
      ] },
      runs: { mon: { sessionId: 'run_erg_b', source: 'manual', localDate: '2026-07-13', startTs: 200, dist: '3', time: '15:00' } },
      bodyWeight: {},
    },
  },
};

async function inspect(page, label, selectors) {
  const result = await page.evaluate((selectors) => {
    const nodes = selectors.flatMap((selector) => [...document.querySelectorAll(selector)]);
    const unique = [...new Set(nodes)].filter((node) => {
      const style = getComputedStyle(node);
      return style.display !== 'none' && style.visibility !== 'hidden' && node.getClientRects().length > 0;
    });
    const undersized = unique.map((node) => {
      const rect = node.getBoundingClientRect();
      return { node: `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ''}.${[...node.classList].join('.')}`, width: rect.width, height: rect.height };
    }).filter(({ width, height }) => width < 43.5 || height < 43.5);
    return {
      count: unique.length,
      undersized,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth,
    };
  }, selectors);
  check(result.count > 0, `${label}: no primary controls found`);
  check(!result.overflow, `${label}: horizontal overflow ${result.scrollWidth}px > ${result.innerWidth}px`);
  for (const item of result.undersized) {
    check(false, `${label}: ${item.node} is ${item.width.toFixed(1)}×${item.height.toFixed(1)}px`);
  }
  return result;
}

async function appPage(width, text200 = false) {
  const context = await createBrowserContext(browser, { viewport: { width, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  await context.addInitScript((seed) => localStorage.setItem('hybrid_engine_v2_state', JSON.stringify(seed)), state);
  const page = await context.newPage();
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: `*,*::before,*::after{transition:none!important;animation:none!important;}${text200 ? 'html{font-size:32px!important;}' : ''}` });
  await page.waitForTimeout(100);
  return { context, page };
}

try {
  // Fresh onboarding owns the first-launch path and is measured independently.
  {
    const context = await createBrowserContext(browser, { viewport: { width: 320, height: 720 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForSelector('#onboardingOverlay.active');
    await inspect(page, 'onboarding 320px', ['#onboardingOverlay .ob-cta', '#onboardingOverlay .ob-toggle-btn', '#onboardingOverlay .ob-skip', '#onboardingOverlay .ob-back-link']);
    await context.close();
  }

  for (const width of WIDTHS) {
    const { context, page } = await appPage(width);
    await inspect(page, `home ${width}px`, ['.bottom-nav .nav-item', '.home-settings-btn', '.home-today-menu-btn', '.home-today-title-btn']);
    const navLabels = await page.$$eval('.bottom-nav .nav-item', (items) => items.map((item) => item.textContent.trim()));
    check(navLabels.join('|') === 'Home|Train|Progress|Plans',
      `home ${width}px: primary navigation was ${navLabels.join('|')}`);
    const homeCurrent = await page.$$eval('.bottom-nav [aria-current="page"]', (items) => items.map((item) => item.textContent.trim()));
    check(homeCurrent.join('|') === 'Home', `home ${width}px: aria-current was ${homeCurrent.join('|')}`);

    await page.click('#view-home [data-action="open-activities"]');
    await page.waitForSelector('#activitiesScreen .activity-history-row');
    await inspect(page, `activities ${width}px`, ['#activitiesScreen .activity-filter', '#activitiesScreen .activity-history-row', '#activitiesScreen .subview-back-btn']);
    const activityKinds = await page.$$eval('#activitiesScreen .activity-history-row', (rows) => rows.map((row) => row.className));
    check(activityKinds.length === 3, `activities ${width}px: expected separate strength + two run rows, got ${activityKinds.length}`);
    check(activityKinds.filter((name) => name.includes('activity-history-row--run')).length === 2,
      `activities ${width}px: same-day runs were not shown separately`);
    await page.click('#activitiesScreen .activity-history-row--run');
    await page.waitForSelector('#activitiesScreen .activity-detail-shell');
    await inspect(page, `activity detail ${width}px`, ['#activitiesScreen .subview-back-btn', '#activitiesScreen .activity-menu-btn', '#activitiesScreen .an-tab']);
    await page.click('#activitiesScreen .subview-back-btn');
    await page.click('#activitiesScreen .subview-back-btn');

    await page.click('#homeSettingsBtn');
    await page.waitForSelector('#settingsOverlay[aria-hidden="false"]');
    await inspect(page, `settings ${width}px`, ['#settingsOverlay .s-back', '#settingsOverlay .s-row', '#settingsOverlay .s-search input', '#settingsOverlay .s-switch', '#settingsOverlay .s-action', '#settingsOverlay .s-input']);
    await page.click('#settingsOverlay [data-action="close-settings"]');
    await page.waitForFunction(() => document.getElementById('settingsOverlay')?.getAttribute('aria-hidden') === 'true');

    await page.click('.bottom-nav [data-target="workout"]');
    await page.waitForSelector('#view-workout.active');
    // Train opens on its landing; enter the cockpit deterministically through
    // the programme picker (the primary may be a check-in on a rest day).
    const secondary = page.locator('#trainLanding .tl-today__secondary');
    if (await secondary.count()) {
      await secondary.first().click();
      await page.waitForSelector('#programWorkoutPicker.active');
      const choice = page.locator('#programWorkoutPicker [data-action="select-program-workout"][data-day="thu"]');
      if (await choice.count()) await choice.first().click();
      else await page.locator('#programWorkoutPicker [data-action="select-program-workout"]').first().click();
    } else {
      const cell = page.locator('#trainLanding .tl-week__day[data-day="thu"]:not([disabled])');
      if (await cell.count()) {
        await cell.first().click();
        const open = page.locator('#trainLanding [data-action="select-program-workout"][data-day="thu"]');
        if (await open.count()) await open.first().click();
        else await page.click('#trainLanding .tl-today__primary');
      } else {
        await page.click('#trainLanding .tl-today__primary');
      }
    }
    await page.waitForSelector('#trainCockpit:not([hidden])');
    const trainCurrent = await page.$$eval('.bottom-nav [aria-current="page"]', (items) => items.map((item) => item.textContent.trim()));
    check(trainCurrent.join('|') === 'Train', `workout ${width}px: aria-current was ${trainCurrent.join('|')}`);
    // Deterministically select a day with a full session including a bodyweight
    // movement (hybrid_engine Thursday = Pull-Ups) so the workout assertions never
    // depend on which weekday the suite happens to run on — today could be a Rest
    // day with no exercises to inspect.
    await page.click('#view-workout .day-pill[data-day="thu"]');
    await page.waitForSelector('#view-workout .cockpit-exercise');
    await inspect(page, `workout ${width}px`, ['#view-workout .day-pill', '#view-workout #startWorkoutBtn', '#view-workout .train-quick-start-btn', '#view-workout .set-num-lbl', '#view-workout .gym-check-wrap']);
    if (width === 360) {
      // Set metadata now lives in the per-set sheet, so the bodyweight path is
      // exercised the way an athlete reaches it: tap the set number, choose the
      // load, close, then tick. The tick must still stamp the same metadata the
      // old inline shortcut did. Dips is Thursday's first bodyweight movement —
      // Pull-Ups live on Tuesday, so naming that card here silently depended on
      // the old check's "first card with a load choice" shortcut.
      const bodyweightCard = page.locator('#view-workout .cockpit-exercise[data-liftname="Dips"]').first();
      check(await bodyweightCard.count() === 1, 'workout 360px: the Dips card is missing from Thursday');
      if (await bodyweightCard.count()) {
        if (await bodyweightCard.evaluate((card) => card.classList.contains('collapsed'))) {
          await bodyweightCard.locator('.cockpit-header-clickzone').click();
        }
        const bodyweightRow = bodyweightCard.locator('.cockpit-set-row').first();
        await bodyweightRow.locator('.set-num-lbl').click();
        await page.waitForSelector('#setSheet.active', { timeout: 5000 });
        const labels = await page.locator('#setSheetLoad button').allTextContents();
        check(labels.join('|') === 'Weighted|Bodyweight|Assisted|Band', `workout 360px: load modes were ${labels.join('|')}`);
        await inspect(page, 'set sheet 360px', ['#setSheetLoad button', '#setSheetType button', '#setSheet .sheet-close-btn']);
        await page.locator('#setSheetLoad button[data-mode="bodyweight"]').click();
        await page.waitForTimeout(150);
        await page.click('#setSheet .sheet-close-btn');
        await page.waitForTimeout(150);
        await bodyweightRow.locator('.input-reps-node').fill('5');
        await bodyweightRow.locator('.gym-check').click();
        await page.waitForTimeout(250);
        const logged = await bodyweightRow.evaluate(async (row) => {
          const lift = row.closest('.cockpit-exercise')?.getAttribute('data-liftname');
          const index = Number.parseInt(row.getAttribute('data-set-index') || '0', 10);
          const state = await import('./js/state.js');
          const set = state.appState.weeks?.[state.appState.currentWeek]?.lifts?.[state.selectedDay]?.[lift]?.[index];
          return { completed: set?.c, bodyweight: set?.bw, mode: set?.loadMode, weight: Number(set?.w) };
        });
        check(logged.completed && logged.bodyweight && logged.mode === 'bodyweight' && logged.weight === 0,
          `workout 360px: first-tap bodyweight log metadata was ${JSON.stringify(logged)}`);
      }
    }

    await page.click('.bottom-nav [data-target="program"]');
    await page.waitForSelector('#view-program.active');
    await inspect(page, `programs ${width}px`, ['#view-program .plans-tab', '#view-program .studio-create-btn', '#view-program .plans-exchange .studio-btn', '#view-program .plans-browse-entry', '#view-program .plan-row__open', '#view-program .plan-row__menu', '#view-program .studio-active__actions .studio-btn']);

    await context.close();
  }

  // The compact AI/coach context is a real download, not a toast over an empty
  // file. Exercise the Settings → Data button through the browser path.
  {
    const { context, page } = await appPage(390);
    await page.click('#homeSettingsBtn');
    await page.waitForSelector('#settingsOverlay[aria-hidden="false"]');
    await page.click('#settingsOverlay [data-action="open-settings-category"][data-context="data-storage"]');
    await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="data.backup"]');
    await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="data.backup"]');
    await page.waitForSelector('#settingsPageHost [data-action="export-training-context"]');
    await page.evaluate(() => {
      try { Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }); } catch (_) {}
    });
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 8000 }).catch(() => null),
      page.click('#settingsOverlay [data-action="export-training-context"]'),
    ]);
    check(Boolean(download && /^openhybrid-training-context-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename())),
      `training context did not download (${download?.suggestedFilename?.() || 'none'})`);
    await context.close();
  }

  const { context, page } = await appPage(360, true);
  await inspect(page, 'home 360px @200% text', ['.bottom-nav .nav-item', '.home-settings-btn', '.home-today-menu-btn']);
  await page.click('#homeSettingsBtn');
  await page.waitForSelector('#settingsOverlay[aria-hidden="false"]');
  await page.click('#settingsOverlay [data-action="open-settings-category"][data-context="training"]');
  await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="training.workout"]');
  await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="training.workout"]');
  await page.waitForSelector('#settingsPageHost .s-page');
  await inspect(page, 'settings 360px @200% text', ['#settingsOverlay .s-back', '#settingsOverlay .s-row', '#settingsOverlay .s-switch', '#settingsOverlay .s-action', '#settingsOverlay .s-input']);
  await page.click('#settingsPageHost .s-back');
  await page.waitForFunction(() => document.querySelector('#settingsPageHost .s-page__title')?.textContent?.trim() === 'Training');
  await page.click('#settingsPageHost .s-back');
  await page.waitForSelector('#settingsPageHost .s-home');
  await page.click('#settingsOverlay [data-action="close-settings"]');
  await page.waitForFunction(() => document.getElementById('settingsOverlay')?.getAttribute('aria-hidden') === 'true');
  await page.click('.bottom-nav [data-target="workout"]');
  await page.waitForSelector('#view-workout.active');
  // The Train landing is itself a primary surface at 200% text, so assert it
  // BEFORE stepping into the cockpit — it is where the tab now opens.
  await inspect(page, 'train landing 360px @200% text', ['#trainLanding .tl-today__primary', '#trainLanding .tl-quick__item', '#trainLanding .tl-section__more']);
  {
    const secondary = page.locator('#trainLanding .tl-today__secondary');
    if (await secondary.count()) {
      await secondary.first().click();
      await page.waitForSelector('#programWorkoutPicker.active');
      const choice = page.locator('#programWorkoutPicker [data-action="select-program-workout"][data-day="thu"]');
      if (await choice.count()) await choice.first().click();
      else await page.locator('#programWorkoutPicker [data-action="select-program-workout"]').first().click();
    } else {
      const cell = page.locator('#trainLanding .tl-week__day[data-day="thu"]:not([disabled])');
      if (await cell.count()) {
        await cell.first().click();
        const open = page.locator('#trainLanding [data-action="select-program-workout"][data-day="thu"]');
        if (await open.count()) await open.first().click();
        else await page.click('#trainLanding .tl-today__primary');
      } else {
        await page.click('#trainLanding .tl-today__primary');
      }
    }
  }
  await page.waitForSelector('#trainCockpit:not([hidden])');
  await inspect(page, 'workout 360px @200% text', ['#view-workout .day-pill', '#view-workout #startWorkoutBtn', '#view-workout .set-num-lbl', '#view-workout .gym-check-wrap']);
  await context.close();
} catch (error) {
  failures.push(error?.stack || error?.message || String(error));
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error('core-ergonomics-check: FAIL\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('core-ergonomics-check: PASS — AA semantic contrast, 44px core targets, phone widths and 200% text.');
