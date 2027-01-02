// =============================================================================
// OpenHybrid 0.43.0 — M0 isolated prototype verification
// -----------------------------------------------------------------------------
// Real Chromium checks on the standalone design prototype:
//   • every route at 320/360/390/412/768/1024/1280/1440/1920/2560 px
//   • Light / dark / AMOLED themes and 200% text stress at key widths
//   • no horizontal document scroll, no visible element clipped off-screen,
//     no interactive target under 44×44 CSS pixels, no external requests
//   • real click/input interactions with stored/visible state assertions
//
// Writes verification/layout-measurements.json and interaction-checks.json.
// Synthetic data only; this never touches production app state.
//
//   node scripts/athlete-os-043-prototype-check.mjs
// =============================================================================
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/design/athlete-os-0.43.0/verification');
const PROTOTYPE_URL = 'docs/design/athlete-os-0.43.0/prototypes/prototype.html';
const ROUTES = [
  'home', 'home-photo', 'desktop', 'calendar', 'editor', 'food', 'food-search', 'food-scan',
  'recipe', 'nutrition-analytics', 'coaching', 'weekly-review', 'server', 'sync', 'conflicts',
  'appearance', 'navigation', 'alternatives', 'home-background-options', 'desktop-food'
];
const WIDTHS = [320, 360, 390, 412, 768, 1024, 1280, 1440, 1920, 2560];
const TEXT_WIDTHS = [320, 390, 768, 1024, 1440];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json'
};

function startServer() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      try {
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
        if (!rel || url.pathname.endsWith('/')) rel = `${rel}index.html`;
        const file = path.resolve(ROOT, rel);
        if (file !== ROOT && !file.startsWith(`${ROOT}${path.sep}`)) throw new Error('unsafe path');
        const body = await readFile(file);
        res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(body);
      } catch {
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('Not found');
      }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

const CHECKS = [];
function check(name, pass, detail = '') {
  CHECKS.push({ name, pass: !!pass, detail: String(detail).slice(0, 500) });
  if (!pass) console.error(`✗ ${name}: ${detail}`);
  else console.log(`✓ ${name}`);
}

function makeUrl(base, route, { theme = 'dark', text = '', accent = '' } = {}) {
  const q = new URLSearchParams({ theme });
  if (text) q.set('text', String(text));
  if (accent) q.set('accent', accent);
  return `${base}/${PROTOTYPE_URL}?${q.toString()}#/${route}`;
}

async function openRoute(browser, base, route, options = {}) {
  const context = await browser.newContext({
    viewport: { width: options.width || 390, height: options.height || 900 },
    reducedMotion: 'reduce'
  });
  const page = await context.newPage();
  const errors = [];
  const externalRequests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    const url = request.url();
    if (/^(data:|blob:|about:)/.test(url)) return;
    try { if (new URL(url).hostname !== '127.0.0.1') externalRequests.push(url); } catch { externalRequests.push(url); }
  });
  await page.goto(makeUrl(base, route, options), { waitUntil: 'load' });
  await page.waitForSelector('#app > *', { timeout: 8000 });
  await page.waitForTimeout(options.settle || 30);
  return { context, page, errors, externalRequests };
}

async function measure(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const ignore = (el) => el.closest('.sr-only, [hidden], .sheet-backdrop[hidden]');
    const inScrollable = (el) => {
      let parent = el.parentElement;
      while (parent && parent !== document.body && parent !== document.documentElement) {
        const overflow = getComputedStyle(parent).overflowX;
        if (overflow === 'auto' || overflow === 'scroll' || overflow === 'hidden' || overflow === 'clip') return true;
        parent = parent.parentElement;
      }
      return false;
    };
    const visible = (el) => {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const label = (el) => `${el.tagName.toLowerCase()}${el.dataset.action ? `[${el.dataset.action}]` : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''} "${(el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 32).replace(/\s+/g, ' ')}"`;
    const clipped = [];
    for (const el of document.querySelectorAll('#app *')) {
      if (ignore(el) || inScrollable(el) || !visible(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.right > vw + 1 || rect.left < -1) clipped.push(label(el));
    }
    const smallControls = [];
    for (const el of document.querySelectorAll('#app button, #app a[href], #app input, #app select, #app textarea, #app [role="button"]')) {
      if (ignore(el) || !visible(el)) continue;
      if (el.tagName === 'INPUT' && ['hidden', 'checkbox', 'radio'].includes(el.type)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 44 || rect.height < 44) {
        smallControls.push(`${label(el)} ${Math.round(rect.width)}×${Math.round(rect.height)}`);
      }
      if (smallControls.length >= 12) break;
    }
    return {
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      clipped: clipped.slice(0, 12),
      clippedCount: clipped.length,
      smallControls: smallControls.slice(0, 12),
      smallCount: smallControls.length
    };
  });
}

async function runLayoutSweep(browser, base) {
  const rows = [];
  const failures = [];
  let externalTotal = 0;
  let pageErrors = 0;
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  const listenerErrors = [];
  const listenerExternal = [];
  page.on('pageerror', (error) => listenerErrors.push(error.message));
  page.on('request', (request) => {
    const url = request.url();
    if (/^(data:|blob:|about:)/.test(url)) return;
    try { if (new URL(url).hostname !== '127.0.0.1') listenerExternal.push(url); } catch { listenerExternal.push(url); }
  });
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ROUTES) {
      await page.goto(makeUrl(base, route, { theme: 'dark' }), { waitUntil: 'load' });
      await page.waitForSelector('#app > *');
      await page.waitForTimeout(20);
      const m = await measure(page);
      const row = { route, width, theme: 'dark', text: 100, ...m };
      rows.push(row);
      if (m.scrollWidth > m.clientWidth + 1) failures.push(`${route}@${width}: document scroll ${m.scrollWidth}>${m.clientWidth}`);
      if (m.clippedCount > 0) failures.push(`${route}@${width}: clipped ${m.clipped.slice(0, 3).join(' | ')}`);
      if (m.smallCount > 0) failures.push(`${route}@${width}: small target ${m.smallControls.slice(0, 3).join(' | ')}`);
    }
  }
  for (const width of TEXT_WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ROUTES) {
      await page.goto(makeUrl(base, route, { theme: 'dark', text: 200 }), { waitUntil: 'load' });
      await page.waitForSelector('#app > *');
      await page.waitForTimeout(20);
      const m = await measure(page);
      const row = { route, width, theme: 'dark', text: 200, ...m };
      rows.push(row);
      if (m.scrollWidth > m.clientWidth + 1) failures.push(`${route}@${width} text200: document scroll ${m.scrollWidth}>${m.clientWidth}`);
      if (m.clippedCount > 0) failures.push(`${route}@${width} text200: clipped ${m.clipped.slice(0, 3).join(' | ')}`);
      // Control sizes are checked at 100% text; at 200% wrapping is expected to reflow, targets remain ≥44.
      if (m.smallCount > 0) failures.push(`${route}@${width} text200: small target ${m.smallControls.slice(0, 3).join(' | ')}`);
    }
  }
  for (const theme of ['light', 'black']) {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const route of ROUTES) {
        await page.goto(makeUrl(base, route, { theme }), { waitUntil: 'load' });
        await page.waitForSelector('#app > *');
        await page.waitForTimeout(20);
        const m = await measure(page);
        rows.push({ route, width, theme, text: 100, ...m });
        if (m.scrollWidth > m.clientWidth + 1) failures.push(`${route}@${width} ${theme}: document scroll ${m.scrollWidth}>${m.clientWidth}`);
        if (m.clippedCount > 0) failures.push(`${route}@${width} ${theme}: clipped ${m.clipped.slice(0, 3).join(' | ')}`);
      }
    }
  }
  await page.close();
  externalTotal = listenerExternal.length;
  pageErrors = listenerErrors.length;
  check('No external network requests from prototype', externalTotal === 0, `${externalTotal} external request(s)`);
  check('No prototype page errors during layout sweep', pageErrors === 0, listenerErrors.slice(0, 3).join('; '));
  check('Layout sweep: no document overflow/clipping/small targets', failures.length === 0, failures.slice(0, 8).join(' ; '));
  return { rows, failures, externalTotal, pageErrors };
}

async function runInteractions(browser, base) {
  const errors = [];

  // -- Appearance: mode, accent, launcher icon, contrast, reset ---------------
  {
    const { context, page, errors: pageErrors } = await openRoute(browser, base, 'appearance', { width: 390 });
    await page.click('[data-action="set-mode"][data-mode="light"]');
    check('Appearance: Light mode applies', await page.evaluate(() => document.documentElement.dataset.theme === 'light'), '');
    await page.click('[data-action="set-accent"][data-accent="violet"]');
    check('Appearance: Violet accent applies', await page.evaluate(() => window.__athleteOsPrototype.state.accent === 'violet' && document.documentElement.style.getPropertyValue('--accent').trim() === '#8b6cf6'), '');
    const contrastText = await page.locator('.settings-preview').innerText();
    check('Appearance: live contrast readout rendered', /AA \d+\.\d:1/.test(contrastText), contrastText.replace(/\n/g, ' ').slice(0, 120));
    await page.click('[data-action="set-icon"][data-icon="christmas"]');
    check('Appearance: launcher icon selection updates', await page.evaluate(() => window.__athleteOsPrototype.state.selectedIcon === 'christmas' && document.querySelector('[data-action="set-icon"][data-icon="christmas"]').getAttribute('aria-pressed') === 'true'), '');
    await page.click('[data-action="set-season"][data-season="on"]');
    check('Appearance: seasonal toggle state updates', await page.evaluate(() => window.__athleteOsPrototype.state.seasonMode === 'on' && document.querySelector('[data-action="set-season"][data-season="on"]').getAttribute('aria-pressed') === 'true'), '');
    await page.click('[data-action="reset-appearance"]');
    check('Appearance: reset restores defaults', await page.evaluate(() => { const s = window.__athleteOsPrototype.state; return s.theme === 'dark' && s.accent === 'teal' && s.selectedIcon === 'studio' && s.seasonMode === 'off'; }), '');
    check('Appearance: no page errors', pageErrors.length === 0, pageErrors.join('; '));
    errors.push(...pageErrors);
    await context.close();
  }

  // -- Home photo background: sliders, remove/restore, picker -----------------
  {
    const { context, page, errors: pageErrors } = await openRoute(browser, base, 'home-photo', { width: 390 });
    check('Home photo: background image renders', await page.evaluate(() => { const bg = document.querySelector('.photo-bg'); if (!bg) return false; const style = getComputedStyle(bg); return style.backgroundImage.includes('synthetic-backdrop.svg') && bg.getBoundingClientRect().width > 300; }), '');
    await page.locator('#photoDim').fill('70');
    check('Home photo: dimming slider updates live', await page.evaluate(() => document.getElementById('photoDimOut').textContent === '70%' && document.querySelector('.photo-hero').style.getPropertyValue('--photo-dim') === '0.70'), '');
    await page.locator('#photoBlur').fill('6');
    check('Home photo: blur slider updates live', await page.evaluate(() => document.getElementById('photoBlurOut').textContent === '6 px' && document.querySelector('.photo-hero').style.getPropertyValue('--photo-blur') === '6px'), '');
    await page.click('[data-action="open-photo-picker"]');
    check('Home photo: picker sheet opens', await page.locator('.sheet[role="dialog"]').isVisible(), '');
    await page.click('[data-action="pick-photo"][data-index="1"]');
    check('Home photo: picker selects alternate fixture', await page.evaluate(() => window.__athleteOsPrototype.state.photo.variant === 1 && document.querySelector('.photo-bg').style.filter.includes('hue-rotate')), '');
    await page.click('[data-action="toggle-photo"]');
    check('Home photo: remove restores Studio surface', await page.evaluate(() => !document.querySelector('.photo-hero') && document.body.innerText.toLowerCase().includes('background removed')), '');
    await page.click('[data-action="restore-photo"]');
    check('Home photo: restore brings hero back', await page.locator('.photo-hero').isVisible(), '');
    check('Home photo: no page errors', pageErrors.length === 0, pageErrors.join('; '));
    errors.push(...pageErrors);
    await context.close();
  }

  // -- Food diary + search: add, remove, undo, units, water -------------------
  {
    const { context, page, errors: pageErrors } = await openRoute(browser, base, 'food', { width: 390 });
    const initial = await page.evaluate(() => window.__athleteOsPrototype.totals());
    await page.click('[data-action="set-energy-unit"][data-unit="kJ"]');
    check('Diary: kJ toggle converts display', await page.evaluate(() => window.__athleteOsPrototype.state.energyUnit === 'kJ' && document.body.innerText.includes('kJ')), '');
    await page.click('[data-action="set-energy-unit"][data-unit="kcal"]');
    const beforeRows = await page.locator('.meal-entry').count();
    await page.locator('.meal-entry .entry-remove').first().click();
    const afterRows = await page.locator('.meal-entry').count();
    check('Diary: remove entry updates list and totals', afterRows === beforeRows - 1, `${beforeRows} -> ${afterRows}`);
    check('Diary: removal toast offers Undo', await page.locator('.toast').isVisible(), await page.locator('.toast').innerText());
    await page.click('[data-action="toast-undo"]');
    check('Diary: Undo restores removed entry', await page.locator('.meal-entry').count() === beforeRows, '');
    await page.click('[data-action="water-plus"]');
    check('Diary: water +250 ml updates', await page.evaluate(() => window.__athleteOsPrototype.state.diary.waterMl === 1850 && document.body.innerText.includes('1.85')), '');
    await page.locator('.meal-add').first().click();
    check('Diary: Add food opens search with target meal', await page.evaluate(() => location.hash === '#/food-search' && window.__athleteOsPrototype.state.searchMeal === 'breakfast'), '');
    await page.locator('#foodSearchInput').fill('chicken');
    await page.waitForTimeout(40);
    const filtered = await page.locator('.food-result').count();
    check('Search: typing filters foods live', filtered === 1 && (await page.locator('.food-result').innerText()).includes('Chicken breast'), String(filtered));
    await page.locator('.food-result').first().click();
    await page.waitForTimeout(30);
    await page.locator('[data-action="add-food"][data-food="food_chicken"]').click();
    const afterAdd = await page.evaluate(() => window.__athleteOsPrototype.totals());
    check('Search: adding Chicken breast updates diary totals', afterAdd.kcal > initial.kcal && afterAdd.protein > initial.protein, `kcal ${initial.kcal} -> ${afterAdd.kcal}`);
    await page.locator('a.back-link[href="#/food"]').click();
    await page.waitForTimeout(40);
    check('Search: back returns to diary with new entry', await page.locator('#app').innerText().then((t) => t.includes('Chicken breast, grilled')), '');
    check('Diary/search: no page errors', pageErrors.length === 0, pageErrors.join('; '));
    errors.push(...pageErrors);
    await context.close();
  }

  // -- Barcode lookup & consent ----------------------------------------------
  {
    const { context, page, errors: pageErrors } = await openRoute(browser, base, 'food-scan', { width: 390 });
    await page.locator('#barcodeInput').fill('9999999999999');
    await page.click('[data-action="lookup-barcode"]');
    check('Barcode: unknown code shows no-match state', await page.locator('#app').innerText().then((t) => t.includes('No cached match')), '');
    await page.locator('#barcodeInput').fill('0000000000017');
    await page.click('[data-action="lookup-barcode"]');
    check('Barcode: cached synthetic match appears', await page.locator('#app').innerText().then((t) => t.includes('Protein bar, choc peanut')), '');
    await page.click('[data-action="toggle-online-lookup"]');
    check('Barcode: online lookup requires explicit toggle', await page.evaluate(() => window.__athleteOsPrototype.state.onlineLookups === true && document.querySelector('[data-action="toggle-online-lookup"]').getAttribute('aria-pressed') === 'true'), '');
    check('Barcode: no page errors', pageErrors.length === 0, pageErrors.join('; '));
    await context.close();
  }

  // -- Recipe: live totals, ingredients, versioned save -----------------------
  {
    const { context, page, errors: pageErrors } = await openRoute(browser, base, 'recipe', { width: 390 });
    const beforeServing = await page.locator('.total-cell').first().innerText();
    await page.locator('[data-input="recipe-servings"]').fill('2');
    await page.waitForTimeout(30);
    const afterServing = await page.locator('.total-cell').first().innerText();
    check('Recipe: servings change recomputes per-serving totals', beforeServing.includes('447 kcal') && afterServing.includes('894 kcal'), `${beforeServing.replace(/\n/g, ' ')} -> ${afterServing.replace(/\n/g, ' ')}`);
    const ingBefore = await page.locator('.ingredient-row').count();
    await page.selectOption('#recipeAddSelect', 'food_banana');
    await page.click('[data-action="add-ingredient"]');
    check('Recipe: add ingredient adds a row', await page.locator('.ingredient-row').count() === ingBefore + 1, '');
    await page.click('[data-action="save-recipe"]');
    check('Recipe: save increments version and preserves history note', await page.evaluate(() => window.__athleteOsPrototype.state.recipe.version === 4 && /v4|version 4/i.test(document.body.innerText) && document.body.innerText.includes('still version 3')), '');
    check('Recipe: no page errors', pageErrors.length === 0, pageErrors.join('; '));
    errors.push(...pageErrors);
    await context.close();
  }

  // -- Daily coaching: alternative, accept, dismiss, undo ---------------------
  {
    const { context, page, errors: pageErrors } = await openRoute(browser, base, 'coaching', { width: 390 });
    await page.click('[data-action="select-coach-alt"][data-index="1"]');
    check('Coaching: alternative selectable', await page.evaluate(() => window.__athleteOsPrototype.state.coach.alt.coach_bench_ready === 1), '');
    await page.click('[data-action="accept-coach"][data-id="coach_bench_ready"]');
    check('Coaching: accept states preview-only with Undo', await page.locator('#app').innerText().then((t) => t.includes('saved as a preview') || t.includes('as a preview')), '');
    check('Coaching: accepted decision stored', await page.evaluate(() => window.__athleteOsPrototype.state.coach.decisions.coach_bench_ready?.state === 'accepted'), '');
    await page.click('[data-action="undo-coach"][data-id="coach_bench_ready"]');
    check('Coaching: Undo reverses decision', await page.evaluate(() => !window.__athleteOsPrototype.state.coach.decisions.coach_bench_ready), '');
    await page.click('[data-action="dismiss-coach"][data-id="coach_bench_ready"]');
    check('Coaching: dismiss reversible and clearly labelled', await page.evaluate(() => window.__athleteOsPrototype.state.coach.decisions.coach_bench_ready?.state === 'dismissed' && document.body.innerText.includes('Dismissed for 7 days')), '');
    check('Coaching: no page errors', pageErrors.length === 0, pageErrors.join('; '));
    errors.push(...pageErrors);
    await context.close();
  }

  // -- Weekly review: accept and undo ----------------------------------------
  {
    const { context, page, errors: pageErrors } = await openRoute(browser, base, 'weekly-review', { width: 1440 });
    await page.click('[data-action="accept-review"][data-id="wr1"]');
    check('Weekly review: accept suggestion records preview-only state', await page.locator('#app').innerText().then((t) => t.includes('Accepted:') && t.includes('preview only')), '');
    await page.click('[data-action="undo-review"][data-id="wr1"]');
    check('Weekly review: undo restores suggestion actions', await page.locator('[data-action="accept-review"][data-id="wr1"]').isVisible(), '');
    check('Weekly review: no page errors', pageErrors.length === 0, pageErrors.join('; '));
    await context.close();
  }

  // -- Sync conflicts: candidate selection, resolve, undo, protected session --
  {
    const { context, page, errors: pageErrors } = await openRoute(browser, base, 'conflicts', { width: 1440 });
    await page.click('[data-action="select-conflict-candidate"][data-id="conflict_squat_target"][data-side="desktop"]');
    check('Conflicts: candidate selection is visible/accessible', await page.evaluate(() => document.querySelector('[data-action="select-conflict-candidate"][data-side="desktop"]').getAttribute('aria-pressed') === 'true'), '');
    await page.click('[data-action="resolve-conflict"][data-id="conflict_squat_target"][data-choice="android"]');
    check('Conflicts: explicit choice resolves with kept value', await page.locator('#app').innerText().then((t) => t.includes('Resolved:') && t.includes('107.5 kg')), '');
    await page.click('[data-action="undo-conflict"][data-id="conflict_squat_target"]');
    check('Conflicts: Undo restores both candidates', await page.locator('[data-action="resolve-conflict"][data-id="conflict_squat_target"]').first().isVisible(), '');
    check('Conflicts: protected active workout has no destructive choice', await page.locator('#app').innerText().then((t) => t.includes('Active workout') && t.includes('never replaced by an older desktop snapshot')), '');
    check('Conflicts: no page errors', pageErrors.length === 0, pageErrors.join('; '));
    await context.close();
  }

  // -- Sync devices: pairing code, revoke, sync now --------------------------
  {
    const { context, page, errors: pageErrors } = await openRoute(browser, base, 'sync', { width: 1440 });
    const codeBefore = await page.locator('.pair-code').innerText();
    await page.click('[data-action="generate-pair-code"]');
    const codeAfter = await page.locator('.pair-code').innerText();
    check('Sync: generate new single-use code changes code', codeBefore !== codeAfter && codeAfter === 'R9D2-W5HN', `${codeBefore} -> ${codeAfter}`);
    await page.click('[data-action="revoke-device"][data-device="dev_android"]');
    check('Sync: revoke device shows revoked state', await page.locator('#app').innerText().then((t) => t.includes('Access revoked')), '');
    await page.click('[data-action="revoke-device"][data-device="dev_android"]');
    check('Sync: revoke is reversible before sync', await page.locator('#app').innerText().then((t) => !t.includes('Access revoked')), '');
    await page.click('[data-action="sync-now"]');
    check('Sync: sync-now reports receipt result', await page.locator('.toast').innerText().then((t) => t.includes('Sync complete')), '');
    check('Sync: no page errors', pageErrors.length === 0, pageErrors.join('; '));
    await context.close();
  }

  // -- Server setup wizard ---------------------------------------------------
  {
    const { context, page, errors: pageErrors } = await openRoute(browser, base, 'server', { width: 1440 });
    await page.click('[data-action="test-connection"]');
    check('Server: test connection shows synthetic healthy result', await page.locator('#app').innerText().then((t) => t.includes('Server reachable at')), '');
    await page.click('[data-action="wizard-step"][data-step="1"]');
    check('Server: secure access step shows HTTPS/passkey rules', await page.locator('#app').innerText().then((t) => t.includes('Put HTTPS in front of it') && t.includes('Passkeys (WebAuthn)')), '');
    await page.click('[data-action="wizard-step"][data-step="3"]');
    check('Server: backup step shows verified schedule', await page.locator('#app').innerText().then((t) => t.includes('Schedule verified backups') && t.includes('Restores are explicit')), '');
    await page.click('[data-action="run-test-backup"]');
    check('Server: test backup action confirms outcome', await page.locator('.toast').innerText().then((t) => t.includes('Test backup completed')), '');
    check('Server: no page errors', pageErrors.length === 0, pageErrors.join('; '));
    await context.close();
  }

  // -- Programme editor: draft, save, add/remove, discard --------------------
  {
    const { context, page, errors: pageErrors } = await openRoute(browser, base, 'editor', { width: 1440 });
    const rowsBefore = await page.locator('.exercise-row').count();
    await page.locator('[data-input="edit-sets"]').first().fill('5');
    check('Editor: edit marks unsaved draft', await page.locator('#editorStatusChip').innerText().then((t) => t.includes('Unsaved draft')), '');
    await page.selectOption('#addExerciseSelect', { label: 'Cable Curl' });
    await page.click('[data-action="add-exercise"]');
    check('Editor: add exercise adds a draft row', await page.locator('.exercise-row').count() === rowsBefore + 1, '');
    await page.click('[data-action="editor-save"]');
    check('Editor: save commits draft and shows confirmation', await page.locator('#app').innerText().then((t) => t.includes('Draft saved') && /Saved Just now/i.test(t)), '');
    await page.locator('[data-input="edit-reps"]').first().fill('6');
    check('Editor: second edit is unsaved', await page.locator('#editorStatusChip').innerText().then((t) => t.includes('Unsaved draft')), '');
    await page.click('[data-action="editor-reset"]');
    check('Editor: discard restores saved reps', await page.locator('[data-input="edit-reps"]').first().inputValue().then((v) => v === '5'), '');
    check('Editor: no page errors', pageErrors.length === 0, pageErrors.join('; '));
    errors.push(...pageErrors);
    await context.close();
  }

  // -- Calendar and navigation ------------------------------------------------
  {
    const { context, page, errors: pageErrors } = await openRoute(browser, base, 'calendar', { width: 1440 });
    await page.click('[data-action="select-day"][data-day="tue"]');
    check('Calendar: selecting a day updates day detail', await page.locator('#app').innerText().then((t) => t.includes('Tue 5 January') && t.includes('Lower A')), '');
    const allCount = await page.locator('.cal-session').count();
    await page.click('[data-action="set-calendar-filter"][data-filter="Strength"]');
    const strengthCount = await page.locator('.cal-session').count();
    check('Calendar: modality filter narrows sessions', allCount === 7 && strengthCount === 2, `${allCount} -> ${strengthCount}`);
    check('Calendar: no page errors', pageErrors.length === 0, pageErrors.join('; '));
    await context.close();
  }
  {
    const { context, page, errors: pageErrors } = await openRoute(browser, base, 'navigation', { width: 1440 });
    await page.click('[data-action="set-nav-concept"][data-concept="B"]');
    check('Navigation: concept B shows five-dock preview', await page.evaluate(() => document.querySelector('.nav-dock-demo').classList.contains('five') && document.querySelector('.nav-dock-demo').innerText.includes('Food')), '');
    await page.click('[data-action="set-nav-concept"][data-concept="A"]');
    check('Navigation: concept A restores four-dock recommendation', await page.evaluate(() => document.querySelector('.nav-dock-demo').classList.contains('four') && document.body.innerText.includes('Four destinations + contextual modules')), '');
    check('Navigation: no page errors', pageErrors.length === 0, pageErrors.join('; '));
    await context.close();
  }

  // -- Home link navigation ---------------------------------------------------
  {
    const { context, page, errors: pageErrors } = await openRoute(browser, base, 'home', { width: 390 });
    await page.locator('a[href="#/food"]').first().click();
    await page.waitForTimeout(40);
    check('Home: Log food reaches food diary', await page.evaluate(() => location.hash === '#/food' && document.body.innerText.toLowerCase().includes('daily energy')), '');
    await page.locator('a.back-link[href="#/home"]').click();
    await page.waitForTimeout(40);
    check('Food: Back returns Home', await page.evaluate(() => location.hash === '#/home' && document.body.innerText.includes('Good morning, Avery')), '');
    check('Home: no page errors', pageErrors.length === 0, pageErrors.join('; '));
    await context.close();
  }

  return { checks: CHECKS, errors };
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const { server, port } = await startServer();
  const base = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch();
  try {
    const started = Date.now();
    console.log('Running prototype layout sweep…');
    const layout = await runLayoutSweep(browser, base);
    const layoutFile = {
      generatedBy: 'scripts/athlete-os-043-prototype-check.mjs',
      release: '0.43.0',
      phase: 'M0',
      syntheticDataOnly: true,
      routes: ROUTES,
      widths: WIDTHS,
      text200Widths: TEXT_WIDTHS,
      themes: ['dark', 'light', 'black'],
      checksRun: layout.rows.length,
      failures: layout.failures,
      externalRequests: layout.externalTotal,
      pageErrors: layout.pageErrors,
      notes: [
        'Each row is a real Chromium render of the isolated prototype. clipped counts elements whose visible bounding box extends outside the viewport; elements inside deliberate inner horizontal scrollers are excluded.',
        'Target sizes are measured in CSS pixels; 44×44 minimum is checked for interactive controls at 100% text and 200% text reflow.',
        'This prototype is documentation only and is never shipped in the staged web root or service-worker precache.'
      ],
      rows: layout.rows
    };
    writeFileSync(path.join(OUT, 'layout-measurements.json'), JSON.stringify(layoutFile, null, 2) + '\n');

    console.log('Running prototype interaction checks…');
    const interactions = await runInteractions(browser, base);
    const failed = interactions.checks.filter((c) => !c.pass);
    const interactionFile = {
      generatedBy: 'scripts/athlete-os-043-prototype-check.mjs',
      release: '0.43.0',
      phase: 'M0',
      syntheticDataOnly: true,
      total: interactions.checks.length,
      passed: interactions.checks.length - failed.length,
      failed: failed.length,
      checks: interactions.checks
    };
    writeFileSync(path.join(OUT, 'interaction-checks.json'), JSON.stringify(interactionFile, null, 2) + '\n');
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`\nLayout checks: ${layout.rows.length} renders · failures ${layout.failures.length} · external requests ${layout.externalTotal}`);
    console.log(`Interactions: ${interactionFile.passed}/${interactionFile.total} passed · ${seconds}s`);
    if (layout.failures.length || failed.length) process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
}

await main();
