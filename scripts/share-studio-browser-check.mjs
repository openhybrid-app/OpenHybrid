// Real-browser regression for Share Studio: the recap entry, template/aspect
// output, PNG and multi-page ZIP exports, presets, keyboard/Back return, and
// the 200% text mobile layout. History's own share entry stays in
// history-browser-check.mjs.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(0);
const { chromium, executablePath } = runtime;
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json',
};
const server = createServer(async (req, res) => {
  try {
    const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\//, '') || 'index.html';
    const bytes = await readFile(path.join(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(bytes);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const fail = (message) => failures.push(message);

function pngSize(bytes) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 24 || signature.some((byte, index) => bytes[index] !== byte)) return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** File names from a ZIP central directory (no extraction needed). */
function zipNames(bytes) {
  const names = [];
  for (let index = 0; index + 46 <= bytes.length; index += 1) {
    if (bytes[index] !== 0x50 || bytes[index + 1] !== 0x4b || bytes[index + 2] !== 0x01 || bytes[index + 3] !== 0x02) continue;
    const length = bytes.readUInt16LE(index + 28);
    names.push(bytes.subarray(index + 46, index + 46 + length).toString('utf8'));
    index += 45 + length;
  }
  return names;
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function openContext({ width = 390, height = 900, state, theme = 'dark' } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme,
    acceptDownloads: true,
  });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value),
    [SYNTHETIC_STORAGE_KEY, JSON.stringify(state || buildSyntheticAthleteState({ theme }))]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  return { context, page, errors };
}

async function openRecap(page, week = '4', day = 'mon') {
  await page.evaluate(([w, d]) => document.dispatchEvent(new CustomEvent('app:open-recap', { detail: { week: w, day: d } })), [week, day]);
  await page.waitForFunction(() => document.getElementById('sessionRecapScreen')?.style.display === 'flex');
}

async function openStudioFromRecap(page) {
  await openRecap(page);
  const button = page.locator('#sessionRecapContent [data-action="share-workout-card"]').first();
  await button.scrollIntoViewIfNeeded();
  await button.click();
  await page.waitForSelector('#shareStudio.active');
  await page.waitForFunction(() => !document.querySelector('[data-studio-action="download"]')?.disabled);
  return button;
}

async function waitForExport(page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForFunction(() => !document.querySelector('[data-studio-action="download"]')?.disabled);
}

async function download(page, selector) {
  const [event] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.locator(selector).click()]);
  const file = await event.path();
  return readFile(file);
}

try {
  // ---- The recap entry, real exports, presets and keyboard return ----------
  {
    const { context, page, errors } = await openContext();
    const shareButton = await openStudioFromRecap(page);

    check(await page.evaluate(() => {
      const dialog = document.querySelector('.share-studio');
      return !!dialog && dialog.contains(document.activeElement);
    }), 'opening Share Studio does not move focus into the dialog');
    check((await page.locator('#shareStudio canvas').getAttribute('aria-label') || '').includes('Upper Strength'),
      'the preview has no accessible description of the session');
    const painted = await page.evaluate(() => {
      const canvas = document.querySelector('#shareStudio canvas');
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set();
      for (let index = 0; index < data.length; index += 4096) colors.add(`${data[index]},${data[index + 1]},${data[index + 2]},${data[index + 3]}`);
      return colors.size;
    });
    check(painted > 2, 'the preview canvas is blank');

    // Every template and aspect is reachable and updates the exported canvas.
    for (const template of ['summary', 'photo', 'strength', 'minimal', 'sticker', 'detailed']) {
      await page.locator(`[data-studio-template="${template}"]`).click();
      await waitForExport(page);
      check(await page.locator(`[data-studio-template="${template}"]`).getAttribute('aria-pressed') === 'true',
        `selecting ${template} did not mark it pressed`);
      for (const aspect of ['story', 'portrait', 'square']) {
        await page.locator(`[data-studio-aspect="${aspect}"]`).click();
        await waitForExport(page);
        const size = await page.evaluate(() => {
          const canvas = document.querySelector('#shareStudio canvas');
          return { width: canvas.width, height: canvas.height };
        });
        const expected = { story: 1920, portrait: 1350, square: 1080 }[aspect];
        check(size.width === 1080 && size.height === expected, `${template}/${aspect} preview is ${size.width}×${size.height}`);
        if (template === 'sticker') {
          const alpha = await page.evaluate(() => document.querySelector('#shareStudio canvas').getContext('2d').getImageData(0, 0, 1, 1).data[3]);
          check(alpha === 0, 'the sticker export is not transparent');
        }
      }
    }

    // A local photo is genuinely rendered, remembers its position on reopen,
    // and is removed without leaving a background in later exports.
    await page.locator('[data-studio-template="photo"]').click();
    await waitForExport(page);
    const noPhoto = await page.locator('#shareStudio canvas').evaluate((canvas) => canvas.toDataURL());
    const pngBase64 = await page.evaluate(() => {
      const photo = document.createElement('canvas');
      photo.width = 160;
      photo.height = 100;
      const ctx = photo.getContext('2d');
      ctx.fillStyle = 'tomato';
      ctx.fillRect(0, 0, 80, 100);
      ctx.fillStyle = 'steelblue';
      ctx.fillRect(80, 0, 80, 100);
      return photo.toDataURL('image/png').split(',')[1];
    });
    await page.locator('#shareStudio input[type="file"]').setInputFiles({
      name: 'synthetic-background.png', mimeType: 'image/png', buffer: Buffer.from(pngBase64, 'base64'),
    });
    await page.waitForFunction(() => document.querySelector('[data-studio-photo-status]')?.textContent === 'Photo ready.');
    await waitForExport(page);
    check(await page.locator('[data-studio-photo="dim"]').inputValue() === '35', 'new photo did not use the documented dimming default');
    const photoDetails = page.locator('#shareStudio details:has([data-studio-photo="dim"])');
    if (await photoDetails.getAttribute('open') === null) await photoDetails.locator('summary').click();
    await page.locator('[data-studio-photo="x"]').press('End');
    await waitForExport(page);
    const withPhoto = await page.locator('#shareStudio canvas').evaluate((canvas) => canvas.toDataURL());
    check(withPhoto !== noPhoto, 'the selected local photo never reached the preview');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#shareStudio.active', { state: 'hidden' });
    await shareButton.click();
    await page.locator('#shareStudio details:has([data-studio-photo="dim"]) summary').click();
    await page.waitForSelector('[data-studio-photo="dim"]', { state: 'visible' });
    await waitForExport(page);
    check(await page.locator('[data-studio-photo="x"]').inputValue() === '100', 'photo position did not survive reopening');
    check(await page.locator('#shareStudio canvas').evaluate((canvas) => canvas.toDataURL()) === withPhoto, 'the selected photo did not survive reopening');
    await page.locator('[data-studio-action="remove-photo"]').click();
    await page.waitForFunction(() => document.querySelector('[data-studio-photo-status]')?.textContent === 'Photo removed.');
    await waitForExport(page);
    check(await page.locator('#shareStudio canvas').evaluate((canvas) => canvas.toDataURL()) === noPhoto, 'the removed photo remained in the preview');

    await page.locator('[data-studio-template="summary"]').click();
    await page.locator('[data-studio-aspect="story"]').click();
    await waitForExport(page);
    const png = await download(page, '[data-studio-action="download"]');
    const size = pngSize(png);
    check(size && size.width === 1080 && size.height === 1920, `Download PNG produced ${size ? `${size.width}×${size.height}` : 'no PNG'}`);
    check(png.length > 10000, 'Download PNG is suspiciously small');

    // A long session paginates; Download all contains one PNG per page.
    await page.locator('details:has([data-studio-setting="exerciseMode"]) summary').click();
    await page.locator('[data-studio-setting="exerciseMode"]').selectOption('sets');
    await waitForExport(page);
    const pagesLabel = (await page.locator('[data-studio-pages]').textContent()).trim();
    const match = /Page 1 of (\d+)/.exec(pagesLabel);
    check(!!match && Number(match[1]) >= 2, `the full-set export did not paginate (${pagesLabel})`);
    check(await page.locator('[data-studio-action="download-all"]').isVisible(), 'Download all is hidden on a multi-page design');
    const zip = await download(page, '[data-studio-action="download-all"]');
    const names = zipNames(zip);
    check(names.length === Number(match?.[1] || 0), `ZIP has ${names.length} entries for ${match?.[1] || 0} pages`);
    check(names[0] === 'openhybrid-workout.png' && names.every((name, index) => index === 0 || name === `openhybrid-workout-${index + 1}.png`),
      `ZIP names are ${names.join(', ')}`);
    const pageOne = await page.evaluate(() => document.querySelector('#shareStudio canvas').toDataURL('image/png'));
    await page.locator('[data-studio-action="next"]').click();
    await waitForExport(page);
    check((await page.locator('[data-studio-pages]').textContent()).trim() === `Page 2 of ${match?.[1]}`,
      'Next did not advance to page 2');
    check(await page.evaluate((previous) => document.querySelector('#shareStudio canvas').toDataURL('image/png') !== previous, pageOne),
      'paging to page 2 did not repaint the preview');
    await page.locator('[data-studio-action="prev"]').click();
    await waitForExport(page);
    check((await page.locator('[data-studio-pages]').textContent()).trim() === `Page 1 of ${match?.[1]}`,
      'Previous did not return to page 1');

    // Presets persist, apply their whole design, and can be removed.
    await page.locator('details:has([data-studio-name]) summary').click();
    await page.locator('[data-studio-template="strength"]').click();
    await waitForExport(page);
    await page.locator('[data-studio-name]').fill('Story strength');
    await page.locator('[data-studio-action="save"]').click();
    await page.waitForFunction(() => document.querySelector('[data-studio-preset-status]')?.textContent.includes('Preset saved'));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('shareStudio')?.classList.contains('active'));
    check(await shareButton.evaluate((el) => el === document.activeElement), 'Escape did not return focus to Share workout');
    check(await page.evaluate(() => document.getElementById('sessionRecapScreen')?.style.display === 'flex'),
      'closing Share Studio also closed the recap it came from');

    await shareButton.click();
    await page.waitForSelector('#shareStudio.active');
    await waitForExport(page);
    await page.locator('details:has([data-studio-name]) summary').click();
    const options = await page.locator('[data-studio-presets] option').allTextContents();
    check(options.includes('Story strength'), `the saved preset did not survive reopening (${options.join(' | ')})`);
    await page.locator('[data-studio-template="photo"]').click();
    await waitForExport(page);
    await page.locator('[data-studio-presets]').selectOption({ label: 'Story strength' });
    await page.locator('[data-studio-action="apply"]').click();
    await waitForExport(page);
    check(await page.locator('[data-studio-template="strength"]').getAttribute('aria-pressed') === 'true',
      'applying a preset did not restore its template');
    await page.locator('[data-studio-action="remove"]').click();
    await page.waitForFunction(() => document.querySelector('[data-studio-preset-status]')?.textContent.includes('Preset deleted'));
    check(!(await page.locator('[data-studio-presets] option').allTextContents()).includes('Story strength'),
      'deleting a preset left it in the picker');

    // Browser Back closes the studio and leaves the recap in place.
    await page.evaluate(() => history.back());
    await page.waitForFunction(() => !document.getElementById('shareStudio')?.classList.contains('active'));
    check(await page.evaluate(() => document.getElementById('sessionRecapScreen')?.style.display === 'flex'),
      'Back from Share Studio did not leave the recap open');
    check(await shareButton.evaluate((el) => el === document.activeElement), 'Back did not return focus to Share workout');
    check(errors.length === 0, `browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ---- 200% text at 320: no sideways overflow, every control reachable ----
  {
    const { context, page, errors } = await openContext({ width: 320, height: 1000 });
    await openStudioFromRecap(page);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      studio: (() => {
        const el = document.querySelector('.share-studio');
        return el ? el.scrollWidth - el.clientWidth : null;
      })(),
    }));
    check(overflow.page <= 2, `200%: the page overflows by ${overflow.page}px`);
    check(overflow.studio <= 2, `200%: the studio panel overflows by ${overflow.studio}px`);
    const targets = await page.evaluate(() => ['close', 'share', 'download'].map((name) => {
      const rect = document.querySelector(`[data-studio-action="${name}"]`).getBoundingClientRect();
      return { name, width: rect.width, height: rect.height, left: rect.left, right: rect.right };
    }));
    for (const target of targets) {
      check(target.width >= 44 && target.height >= 44, `200%: ${target.name} is ${target.width}×${target.height}`);
      check(target.left >= -1 && target.right <= 321, `200%: ${target.name} is outside the viewport`);
    }
    const presets = page.locator('details:has([data-studio-name])');
    await presets.locator('summary').scrollIntoViewIfNeeded();
    await presets.locator('summary').click();
    await presets.locator('[data-studio-name]').fill('Large text preset');
    await page.locator('[data-studio-action="save"]').scrollIntoViewIfNeeded();
    await page.locator('[data-studio-action="save"]').click();
    await page.waitForFunction(() => document.querySelector('[data-studio-preset-status]')?.textContent.includes('Preset saved'));

    // At 200% the preview is tall; the scroll area must not hide the page
    // controls under the fixed footer once they are scrolled into view.
    await page.locator('details:has([data-studio-setting="exerciseMode"]) summary').click();
    await page.locator('[data-studio-setting="exerciseMode"]').selectOption('sets');
    await waitForExport(page);
    const pages = page.locator('.share-studio__pages');
    check(await pages.evaluate((el) => !el.hidden), '200%: the full-set preview has no page controls');
    await page.locator('[data-studio-action="next"]').scrollIntoViewIfNeeded();
    const reachable = await page.evaluate(() => {
      const next = document.querySelector('[data-studio-action="next"]').getBoundingClientRect();
      const footer = document.querySelector('.share-studio__footer').getBoundingClientRect();
      return { nextBottom: next.bottom, footerTop: footer.top };
    });
    check(reachable.nextBottom <= reachable.footerTop + 1,
      `200%: the page controls sit under the footer (${reachable.nextBottom} > ${reachable.footerTop})`);
    check(errors.length === 0, `200% browser errors: ${errors.join(' | ')}`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  for (const message of failures) console.error(`FAIL: ${message}`);
  console.error(`${failures.length} Share Studio check(s) failed`);
  process.exit(1);
}
console.log('Share Studio browser check passed.');
