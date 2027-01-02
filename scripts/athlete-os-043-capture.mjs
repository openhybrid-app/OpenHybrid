// =============================================================================
// OpenHybrid 0.43.0 — M0 isolated prototype real-browser capture
// -----------------------------------------------------------------------------
// Renders the standalone design prototype in real Chromium at mobile, tablet
// and desktop widths, in Light / Studio dark / AMOLED, at 200% text, and with
// real interactive state changes. Synthetic data only; no network requests
// leave localhost. Writes screenshots, a machine-readable manifest and the
// indexed offline gallery under docs/design/athlete-os-0.43.0/.
//
//   node scripts/athlete-os-043-capture.mjs
// =============================================================================
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESIGN = 'docs/design/athlete-os-0.43.0';
const GALLERY = path.join(ROOT, DESIGN, 'gallery');
const PROTOTYPE_URL = 'docs/design/athlete-os-0.43.0/prototypes/prototype.html';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon'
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
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not found');
      }
    });
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({ server, port: address.port });
    });
  });
}

const manifest = {
  generatedBy: 'scripts/athlete-os-043-capture.mjs',
  release: '0.43.0',
  phase: 'M0',
  syntheticDataOnly: true,
  note: 'Isolated design prototype captures. No production screen, schema, service worker or PR #48 data was changed. All athlete, health, nutrition, sync and server values are synthetic.',
  concepts: [
    { id: 1, title: 'Refined personalised mobile Home', route: '#/home', device: 'mobile' },
    { id: 2, title: 'Home with a personal photographic background', route: '#/home-photo', device: 'mobile' },
    { id: 3, title: 'Desktop athlete dashboard', route: '#/desktop', device: 'desktop' },
    { id: 4, title: 'Desktop training calendar', route: '#/calendar', device: 'desktop' },
    { id: 5, title: 'Desktop workout and programme editor', route: '#/editor', device: 'desktop' },
    { id: 6, title: 'Mobile nutrition diary', route: '#/food', device: 'mobile' },
    { id: 7, title: 'Barcode and food search', route: '#/food-search · #/food-scan', device: 'mobile' },
    { id: 8, title: 'Recipe creation', route: '#/recipe', device: 'mobile' },
    { id: 9, title: 'Nutrition analytics', route: '#/nutrition-analytics', device: 'adaptive' },
    { id: 10, title: 'Daily coaching', route: '#/coaching', device: 'mobile' },
    { id: 11, title: 'Weekly coaching review', route: '#/weekly-review', device: 'desktop' },
    { id: 12, title: 'Self-hosted server setup', route: '#/server', device: 'desktop' },
    { id: 13, title: 'Device pairing and sync status', route: '#/sync', device: 'desktop' },
    { id: 14, title: 'Sync conflict resolution', route: '#/conflicts', device: 'desktop' },
    { id: 15, title: 'Appearance and launcher icon settings', route: '#/appearance', device: 'mobile' },
    { id: 16, title: 'Integrated navigation across all features', route: '#/navigation', device: 'desktop' }
  ],
  captures: [],
  comparisonSheets: []
};

let BASE = '';
const pages = new Map();

async function freshPage(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return { context, page, errors };
}

function urlFor({ route, theme = 'dark', accent = '', text = '', extra = '' }) {
  const query = new URLSearchParams();
  if (theme) query.set('theme', theme);
  if (accent) query.set('accent', accent);
  if (text) query.set('text', String(text));
  if (extra) {
    for (const part of extra.split('&')) {
      const [key, value] = part.split('=');
      if (key) query.set(key, decodeURIComponent(value || ''));
    }
  }
  return `${BASE}/${PROTOTYPE_URL}?${query.toString()}${route}`;
}

async function prepare(page, options) {
  await page.setViewportSize({ width: options.width, height: options.height || (options.device === 'mobile' ? 844 : 900) });
  await page.goto('about:blank');
  await page.goto(urlFor(options), { waitUntil: 'load' });
  await page.waitForSelector('#app > *', { timeout: 8000 });
  await page.evaluate(async () => { if (document.fonts?.ready) await document.fonts.ready; });
  if (!options.before) await page.waitForTimeout(60);
}

async function capture(browser, options) {
  const { page, context, errors } = await freshPage(browser);
  await prepare(page, options);
  if (options.before) await options.before(page);
  await page.waitForTimeout(options.waitMs || 140);
  const file = path.join(GALLERY, options.file);
  const fullPage = !!options.fullPage;
  const docHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.screenshot({ path: file, fullPage });
  const bytes = statSync(file).size;
  if (errors.length) throw new Error(`Prototype error in ${options.file}: ${errors.join('; ')}`);
  manifest.captures.push({
    file: `${DESIGN}/gallery/${options.file}`,
    title: options.title,
    caption: options.caption || '',
    concept: options.concept || null,
    section: options.section || 'core',
    route: options.route,
    device: options.device || (options.width <= 480 ? 'mobile' : options.width < 1100 ? 'tablet' : 'desktop'),
    width: options.width,
    height: fullPage ? docHeight : options.height || (options.device === 'mobile' ? 844 : 900),
    viewportHeight: options.height || (options.device === 'mobile' ? 844 : 900),
    fullPage,
    theme: options.theme || 'dark',
    accent: options.accent || 'teal',
    textScale: options.text ? Number(options.text) : 100,
    bytes
  });
  await context.close();
}

const mapGeo = { x: 50, y: 45 };

const CAPTURES = [
  // ---- Concept 1: Refined personalised mobile Home -------------------------
  { file: '01-home-mobile-dark-390.png', title: 'Refined personalised Home', concept: 1, section: 'core', route: '#/home', width: 390, height: 844, theme: 'dark', caption: 'Mobile Home: five-item default dock (Home, Train, History, Analytics, Plans), Today decision, readiness, week rail, optional Fuel/Coach cards, quick actions.' },
  { file: '01-home-mobile-dark-390-full.png', title: 'Home — full content', concept: 1, section: 'core', route: '#/home', width: 390, height: 1430, theme: 'dark', caption: 'Full mobile Home content in a tall viewport (fixed dock stays at the bottom).' },
  { file: '01-home-mobile-light-390.png', title: 'Home — Light', concept: 1, section: 'themes', route: '#/home', width: 390, height: 844, theme: 'light', caption: 'The same Home in Studio Light; semantic tokens and status colours unchanged.' },
  { file: '01-home-mobile-black-390.png', title: 'Home — AMOLED', concept: 1, section: 'themes', route: '#/home', width: 390, height: 844, theme: 'black', caption: 'True-black AMOLED surfaces with the existing Studio teal action and status tokens.' },
  { file: '01-home-mobile-violet-390.png', title: 'Home — Violet accent', concept: 1, section: 'themes', route: '#/home', width: 390, height: 844, theme: 'dark', accent: 'violet', caption: 'User-selected accent with derived contrast-safe accent text and action fill.' },
  { file: '01-home-mobile-dark-320.png', title: 'Home — 320 px', concept: 1, section: 'responsive', route: '#/home', width: 320, height: 844, theme: 'dark', caption: 'Narrow 320 px reflow with no horizontal overflow.' },
  { file: '01-home-mobile-dark-390-text200.png', title: 'Home — 200% text', concept: 1, section: 'accessibility', route: '#/home', width: 390, height: 844, theme: 'dark', text: '200', caption: 'True 200% root text; week rail and metrics reflow without clipping or horizontal scrolling.' },
  { file: '01-home-mobile-dark-768.png', title: 'Home — tablet 768 px', concept: 1, section: 'responsive', route: '#/home', width: 768, height: 1024, theme: 'dark', caption: 'Tablet width: content column expands cleanly with the persistent bottom dock preserved.' },

  // ---- Concept 2: Home with personal photograph ----------------------------
  { file: '02-home-photo-mobile-dark-390.png', title: 'Home with personal photo background', concept: 2, section: 'core', route: '#/home-photo', width: 390, height: 1120, theme: 'dark', caption: 'Synthetic fixture backdrop as a full-bleed hero with bounded scrim, dimming, blur, focus sliders and remove/restore controls.' },
  { file: '02-home-photo-mobile-light-390.png', title: 'Home photo — Light', concept: 2, section: 'themes', route: '#/home-photo', width: 390, height: 1120, theme: 'light', caption: 'Light Studio below the hero; hero keeps a dark scrim so text stays readable over any photo.' },
  { file: '02-home-photo-mobile-dark-320.png', title: 'Home photo — 320 px', concept: 2, section: 'responsive', route: '#/home-photo', width: 320, height: 1120, theme: 'dark', caption: 'Narrow width keeps controls and text readable without overflow.' },
  { file: '02-home-photo-mobile-dark-390-removed.png', title: 'Home photo removed', concept: 2, section: 'states', route: '#/home-photo', width: 390, height: 900, theme: 'dark', caption: 'After tapping Remove photo: Studio surface restored with a clear restore action; no image is deleted by cancel.', before: async (page) => { await page.click('[data-action="toggle-photo"]'); } },

  // ---- Concept 3: Desktop athlete dashboard --------------------------------
  { file: '03-desktop-dashboard-dark-1440.png', title: 'Desktop athlete dashboard', concept: 3, section: 'core', route: '#/desktop', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Persistent sidebar + 12-column Studio dashboard: decision, readiness, week, Fuel, strength trend, load and bodyweight.' },
  { file: '03-desktop-dashboard-light-1440.png', title: 'Dashboard — Light', concept: 3, section: 'themes', route: '#/desktop', width: 1440, height: 900, theme: 'light', fullPage: true, caption: 'Light Studio dashboard.' },
  { file: '03-desktop-dashboard-black-1440.png', title: 'Dashboard — AMOLED', concept: 3, section: 'themes', route: '#/desktop', width: 1440, height: 900, theme: 'black', fullPage: true, caption: 'AMOLED black desktop surfaces.' },
  { file: '03-desktop-dashboard-dark-768.png', title: 'Dashboard — tablet 768 px', concept: 3, section: 'responsive', route: '#/desktop', width: 768, height: 1024, theme: 'dark', fullPage: true, caption: 'Tablet: sidebar collapses to a compact top bar; cards stack with no horizontal overflow.' },
  { file: '03-desktop-dashboard-dark-1024.png', title: 'Dashboard — 1024 px', concept: 3, section: 'responsive', route: '#/desktop', width: 1024, height: 900, theme: 'dark', fullPage: true, caption: 'Small laptop breakpoint with condensed sidebar and two-column card flow.' },
  { file: '03-desktop-dashboard-dark-1920.png', title: 'Dashboard — 1920 px', concept: 3, section: 'responsive', route: '#/desktop', width: 1920, height: 1080, theme: 'dark', fullPage: true, caption: 'Wide desktop: bounded content width with mindful whitespace.' },
  { file: '03-desktop-dashboard-dark-2560.png', title: 'Dashboard — 2560 px', concept: 3, section: 'responsive', route: '#/desktop', width: 2560, height: 1440, theme: 'dark', fullPage: true, caption: 'Very wide display: content stays bounded instead of stretching cards edge to edge.' },
  { file: '03-desktop-dashboard-dark-390.png', title: 'Dashboard — 390 px reflow', concept: 3, section: 'responsive', route: '#/desktop', width: 390, height: 844, theme: 'dark', fullPage: true, caption: 'Narrow viewport reflow of the same desktop route; no horizontal scrolling.' },
  { file: '03-desktop-dashboard-dark-1440-text200.png', title: 'Dashboard — 200% text', concept: 3, section: 'accessibility', route: '#/desktop', width: 1440, height: 900, theme: 'dark', text: '200', caption: 'Desktop at true 200% root text; sidebar yields to a single-column reflow instead of clipping.' },

  // ---- Concept 4: Desktop training calendar --------------------------------
  { file: '04-desktop-calendar-dark-1440.png', title: 'Desktop training calendar', concept: 4, section: 'core', route: '#/calendar', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Seven-column week with modality filters, drag handles, day detail, month overview and planning context.' },
  { file: '04-desktop-calendar-light-1440.png', title: 'Calendar — Light', concept: 4, section: 'themes', route: '#/calendar', width: 1440, height: 900, theme: 'light', fullPage: true, caption: 'Light calendar.' },
  { file: '04-desktop-calendar-dark-1024.png', title: 'Calendar — 1024 px', concept: 4, section: 'responsive', route: '#/calendar', width: 1024, height: 900, theme: 'dark', fullPage: true, caption: '1024 px keeps the week grid usable while moving day detail below.' },
  { file: '04-desktop-calendar-selected-tuesday-dark-1440.png', title: 'Calendar — Tuesday selected', concept: 4, section: 'states', route: '#/calendar', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'After real click on Tuesday: day detail and selected outline update.', before: async (page) => { await page.click('[data-action="select-day"][data-day="tue"]'); } },

  // ---- Concept 5: Desktop workout / programme editor -----------------------
  { file: '05-desktop-editor-dark-1440.png', title: 'Desktop workout & programme editor', concept: 5, section: 'core', route: '#/editor', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Plan → Week → Day three-pane editor with exercise targets, progression rule and protected snapshot contract.' },
  { file: '05-desktop-editor-light-1440.png', title: 'Editor — Light', concept: 5, section: 'themes', route: '#/editor', width: 1440, height: 900, theme: 'light', fullPage: true, caption: 'Light editor.' },
  { file: '05-desktop-editor-draft-light-1440.png', title: 'Editor — unsaved draft state', concept: 5, section: 'states', route: '#/editor', width: 1440, height: 900, theme: 'light', fullPage: true, caption: 'After editing a set count, the draft badge appears and Save/Discard control the transaction.', before: async (page) => { const input = page.locator('[data-input="edit-sets"]').first(); await input.fill('5'); } },

  // ---- Concept 6: Mobile nutrition diary -----------------------------------
  { file: '06-food-mobile-dark-390.png', title: 'Mobile nutrition diary', concept: 6, section: 'core', route: '#/food', width: 390, height: 844, theme: 'dark', caption: 'Daily energy, macro progress, meals with provenance, structured additions and water tracker.' },
  { file: '06-food-mobile-dark-390-full.png', title: 'Food diary — full content', concept: 6, section: 'core', route: '#/food', width: 390, height: 1750, theme: 'dark', caption: 'Full diary including water, quick actions and data provenance note.' },
  { file: '06-food-mobile-light-390.png', title: 'Food diary — Light', concept: 6, section: 'themes', route: '#/food', width: 390, height: 844, theme: 'light', caption: 'Light Studio diary.' },
  { file: '06-food-mobile-black-390.png', title: 'Food diary — AMOLED', concept: 6, section: 'themes', route: '#/food', width: 390, height: 844, theme: 'black', caption: 'AMOLED diary.' },
  { file: '06-food-mobile-dark-320.png', title: 'Food diary — 320 px', concept: 6, section: 'responsive', route: '#/food', width: 320, height: 844, theme: 'dark', caption: '320 px diary reflow without overflow.' },
  { file: '06-food-mobile-dark-390-text200.png', title: 'Food diary — 200% text', concept: 6, section: 'accessibility', route: '#/food', width: 390, height: 844, theme: 'dark', text: '200', caption: 'True 200% text: macro rows stack and labels wrap without clipping.' },
  { file: '06-food-mobile-kj-dark-390.png', title: 'Food diary — kJ display', concept: 6, section: 'states', route: '#/food', width: 390, height: 844, theme: 'dark', caption: 'Real click on kJ switches energy display while stored values remain canonical.', before: async (page) => { await page.click('[data-action="set-energy-unit"][data-unit="kJ"]'); } },
  { file: '06-food-added-from-search-dark-390.png', title: 'Diary after adding a searched food', concept: 6, section: 'states', route: '#/food', width: 390, height: 844, theme: 'dark', caption: 'After adding Greek yoghurt from search to Lunch: entry appears and totals update.', before: async (page) => { await page.evaluate(() => { window.__athleteOsPrototype.addFood('food_yoghurt', 170, 'lunch', '170 g tub'); window.__athleteOsPrototype.render(); }); await page.waitForTimeout(40); } },

  // ---- Concept 7: Food search & barcode scan -------------------------------
  { file: '07-food-search-mobile-dark-390.png', title: 'Food search with provenance', concept: 7, section: 'core', route: '#/food-search', width: 390, height: 1100, theme: 'dark', caption: 'Offline search, source filters, recent/favourites, serving and meal picker, and add-to-diary action.' },
  { file: '07-food-search-mobile-light-390.png', title: 'Food search — Light', concept: 7, section: 'themes', route: '#/food-search', width: 390, height: 1100, theme: 'light', caption: 'Light search.' },
  { file: '07-food-scan-mobile-dark-390.png', title: 'Barcode scan & cached match', concept: 7, section: 'core', route: '#/food-scan', width: 390, height: 1100, theme: 'dark', caption: 'Simulated camera view, manual barcode fallback, cached match with provenance and explicit privacy control.' },
  { file: '07-food-scan-mobile-light-390.png', title: 'Barcode scan — Light', concept: 7, section: 'themes', route: '#/food-scan', width: 390, height: 1100, theme: 'light', caption: 'Light scan view.' },

  // ---- Concept 8: Recipe creation ------------------------------------------
  { file: '08-recipe-mobile-dark-390.png', title: 'Recipe creation and live totals', concept: 8, section: 'core', route: '#/recipe', width: 390, height: 1350, theme: 'dark', caption: 'Ingredients, servings, cooked weight, live per-serving/per-100 g totals and historical snapshot warning.' },
  { file: '08-recipe-mobile-light-390.png', title: 'Recipe — Light', concept: 8, section: 'themes', route: '#/recipe', width: 390, height: 1350, theme: 'light', caption: 'Light recipe builder.' },
  { file: '08-recipe-saved-dark-390.png', title: 'Recipe — saved version state', concept: 8, section: 'states', route: '#/recipe', width: 390, height: 1350, theme: 'dark', caption: 'After adding an ingredient and saving: version increments, toast confirms, past diary entries are untouched.', before: async (page) => { await page.selectOption('#recipeAddSelect', 'food_banana'); await page.click('[data-action="add-ingredient"]'); await page.click('[data-action="save-recipe"]'); } },

  // ---- Concept 9: Nutrition analytics --------------------------------------
  { file: '09-nutrition-analytics-desktop-dark-1440.png', title: 'Nutrition analytics — desktop', concept: 9, section: 'core', route: '#/nutrition-analytics', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Observed weight trend with gaps, intake vs target, logged-day adherence and an explicitly estimated maintenance range with confidence.' },
  { file: '09-nutrition-analytics-desktop-light-1440.png', title: 'Nutrition analytics — Light', concept: 9, section: 'themes', route: '#/nutrition-analytics', width: 1440, height: 900, theme: 'light', fullPage: true, caption: 'Light nutrition insights.' },
  { file: '09-nutrition-analytics-mobile-dark-390.png', title: 'Nutrition analytics — mobile', concept: 9, section: 'core', route: '#/nutrition-analytics', width: 390, height: 844, theme: 'dark', fullPage: true, caption: 'Mobile single-column nutrition insights with the same canonical values.' },
  { file: '09-nutrition-analytics-mobile-dark-390-text200.png', title: 'Nutrition analytics — 200% text', concept: 9, section: 'accessibility', route: '#/nutrition-analytics', width: 390, height: 844, theme: 'dark', text: '200', fullPage: true, caption: 'True 200% text reflow on mobile analytics.' },

  // ---- Concept 10: Daily coaching ------------------------------------------
  { file: '10-coaching-mobile-dark-390.png', title: 'Daily coaching', concept: 10, section: 'core', route: '#/coaching', width: 390, height: 844, theme: 'dark', caption: 'Recommendation with what, why, recorded evidence, confidence, missing data, alternatives and reversible actions.' },
  { file: '10-coaching-mobile-dark-390-full.png', title: 'Daily coaching — full content', concept: 10, section: 'core', route: '#/coaching', width: 390, height: 1880, theme: 'dark', caption: 'Full daily coaching with secondary notes and on-device privacy statement.' },
  { file: '10-coaching-mobile-light-390.png', title: 'Daily coaching — Light', concept: 10, section: 'themes', route: '#/coaching', width: 390, height: 844, theme: 'light', caption: 'Light coaching.' },
  { file: '10-coaching-mobile-dark-320.png', title: 'Daily coaching — 320 px', concept: 10, section: 'responsive', route: '#/coaching', width: 320, height: 844, theme: 'dark', caption: '320 px coaching reflow.' },
  { file: '10-coaching-mobile-dark-390-text200.png', title: 'Daily coaching — 200% text', concept: 10, section: 'accessibility', route: '#/coaching', width: 390, height: 844, theme: 'dark', text: '200', caption: 'True 200% text coaching.' },
  { file: '10-coaching-accepted-dark-390.png', title: 'Coaching — accepted alternative', concept: 10, section: 'states', route: '#/coaching', width: 390, height: 844, theme: 'dark', caption: 'After choosing an alternative and accepting: clearly stated as a preview only with Undo.', before: async (page) => { await page.click('[data-action="select-coach-alt"][data-index="1"]'); await page.click('[data-action="accept-coach"]'); } },

  // ---- Concept 11: Weekly coaching review ----------------------------------
  { file: '11-weekly-review-desktop-dark-1440.png', title: 'Weekly coaching review — desktop', concept: 11, section: 'core', route: '#/weekly-review', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Completion, load context, data coverage, suggestions with evidence/confidence/alternatives, next week and progress signals.' },
  { file: '11-weekly-review-desktop-light-1440.png', title: 'Weekly review — Light', concept: 11, section: 'themes', route: '#/weekly-review', width: 1440, height: 900, theme: 'light', fullPage: true, caption: 'Light weekly review.' },
  { file: '11-weekly-review-accepted-dark-1440.png', title: 'Weekly review — accepted suggestion', concept: 11, section: 'states', route: '#/weekly-review', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Accepted suggestion states preview only and offers Undo.', before: async (page) => { await page.click('[data-action="accept-review"]'); } },

  // ---- Concept 12: Self-hosted server setup --------------------------------
  { file: '12-server-setup-desktop-dark-1440.png', title: 'Self-hosted server setup', concept: 12, section: 'core', route: '#/server', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Four-step guided setup with Docker Compose, HTTPS reverse proxy, profile creation, backups and health panel.' },
  { file: '12-server-setup-desktop-light-1440.png', title: 'Server setup — Light', concept: 12, section: 'themes', route: '#/server', width: 1440, height: 900, theme: 'light', fullPage: true, caption: 'Light server setup.' },
  { file: '12-server-setup-access-dark-1440.png', title: 'Server setup — secure access step', concept: 12, section: 'states', route: '#/server', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Step 2 shows reverse-proxy example, passkey/HTTPS rules, no default credentials and device pairing expiry.', before: async (page) => { await page.click('[data-action="wizard-step"][data-step="1"]'); } },
  { file: '12-server-setup-backup-dark-1440.png', title: 'Server setup — backup step', concept: 12, section: 'states', route: '#/server', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Step 4 shows schedule, verified backup state, retention and restore-test action.', before: async (page) => { await page.click('[data-action="wizard-step"][data-step="3"]'); } },

  // ---- Concept 13: Device pairing and sync status --------------------------
  { file: '13-sync-status-desktop-dark-1440.png', title: 'Device pairing & sync status', concept: 13, section: 'core', route: '#/sync', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Connected status, pending changes, protected active workout, paired devices, sync receipt, pairing code and backups.' },
  { file: '13-sync-status-desktop-light-1440.png', title: 'Sync status — Light', concept: 13, section: 'themes', route: '#/sync', width: 1440, height: 900, theme: 'light', fullPage: true, caption: 'Light sync status.' },
  { file: '13-sync-status-desktop-1024.png', title: 'Sync status — 1024 px', concept: 13, section: 'responsive', route: '#/sync', width: 1024, height: 900, theme: 'dark', fullPage: true, caption: '1024 px single-column sync layout.' },
  { file: '13-sync-status-mobile-dark-390.png', title: 'Sync status — 390 px reflow', concept: 13, section: 'responsive', route: '#/sync', width: 390, height: 844, theme: 'dark', fullPage: true, caption: 'Mobile reflow of the sync route with no horizontal overflow.' },
  { file: '13-sync-generated-code-dark-1440.png', title: 'Sync — regenerated pairing code', concept: 13, section: 'states', route: '#/sync', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'After generating a new code: single-use code and expiry refresh.', before: async (page) => { await page.click('[data-action="generate-pair-code"]'); } },

  // ---- Concept 14: Sync conflict resolution --------------------------------
  { file: '14-conflict-desktop-dark-1440.png', title: 'Sync conflict resolution', concept: 14, section: 'core', route: '#/conflicts', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Two preserved candidates per same-field edit, explicit keep choices, protected active workout and clock-independent explanation.' },
  { file: '14-conflict-desktop-light-1440.png', title: 'Conflict resolution — Light', concept: 14, section: 'themes', route: '#/conflicts', width: 1440, height: 900, theme: 'light', fullPage: true, caption: 'Light conflict review.' },
  { file: '14-conflict-mobile-dark-390.png', title: 'Conflict resolution — mobile reflow', concept: 14, section: 'responsive', route: '#/conflicts', width: 390, height: 844, theme: 'dark', fullPage: true, caption: 'Mobile reflow of conflict resolution.' },
  { file: '14-conflict-resolved-dark-1440.png', title: 'Conflict — resolved state', concept: 14, section: 'states', route: '#/conflicts', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'After choosing Keep Android: resolution recorded, queued for the other device and reversible with Undo.', before: async (page) => { await page.click('[data-action="resolve-conflict"][data-id="conflict_squat_target"][data-choice="android"]'); } },

  // ---- Concept 15: Appearance and launcher icons ---------------------------
  { file: '15-appearance-mobile-dark-390.png', title: 'Appearance & launcher icon settings', concept: 15, section: 'core', route: '#/appearance', width: 390, height: 844, theme: 'dark', caption: 'Mode, accent contrast, seasonal themes, typography/density, background entry and adaptive launcher icon grid.' },
  { file: '15-appearance-mobile-dark-390-full.png', title: 'Appearance — full settings page', concept: 15, section: 'core', route: '#/appearance', width: 390, height: 844, theme: 'dark', fullPage: true, caption: 'Full appearance page including seasonal themes, typography/density, background entry, launcher icon grid and reset.' },
  { file: '15-appearance-mobile-light-390.png', title: 'Appearance — Light', concept: 15, section: 'themes', route: '#/appearance', width: 390, height: 844, theme: 'light', caption: 'Light appearance settings.' },
  { file: '15-appearance-mobile-dark-320.png', title: 'Appearance — 320 px', concept: 15, section: 'responsive', route: '#/appearance', width: 320, height: 844, theme: 'dark', caption: '320 px appearance settings.' },
  { file: '15-appearance-mobile-dark-390-text200.png', title: 'Appearance — 200% text', concept: 15, section: 'accessibility', route: '#/appearance', width: 390, height: 844, theme: 'dark', text: '200', caption: 'True 200% text appearance settings; swatches and icon tiles reflow to two columns.' },
  { file: '15-appearance-violet-icons-dark-390.png', title: 'Appearance — violet accent & Christmas icon', concept: 15, section: 'states', route: '#/appearance', width: 390, height: 844, theme: 'dark', caption: 'Interactive state after choosing violet accent and the Christmas launcher icon: live preview, contrast badge and selection update.', before: async (page) => { await page.click('[data-action="set-accent"][data-accent="violet"]'); await page.click('[data-action="set-icon"][data-icon="christmas"]'); await page.click('[data-action="set-season"][data-season="on"]'); } },

  // ---- Concept 16: Integrated navigation -----------------------------------
  { file: '16-navigation-desktop-dark-1440.png', title: 'Integrated navigation — concept A', concept: 16, section: 'core', route: '#/navigation', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Modified Concept A: five-item default (Home, Train, History, Analytics, Plans) + optional four-item mode, History primary destination, contextual Fuel/Coach, tap paths and integrated entry map.' },
  { file: '16-navigation-desktop-light-1440.png', title: 'Navigation — Light', concept: 16, section: 'themes', route: '#/navigation', width: 1440, height: 900, theme: 'light', fullPage: true, caption: 'Light navigation concepts.' },
  { file: '16-navigation-mobile-dark-390.png', title: 'Navigation — mobile reflow', concept: 16, section: 'responsive', route: '#/navigation', width: 390, height: 844, theme: 'dark', fullPage: true, caption: 'Mobile reflow of the navigation concept comparison.' },
  { file: '16-history-mobile-dark-390.png', title: 'History primary destination — five-item default', concept: 16, section: 'core', route: '#/history', width: 390, height: 844, theme: 'dark', caption: 'History remains a genuine primary destination with persistent five-item navigation, search, modality filters, calendar/list and exact record details.' },
  { file: '16-history-calendar-mobile-dark-390.png', title: 'History calendar view', concept: 16, section: 'states', route: '#/history', width: 390, height: 844, theme: 'dark', caption: 'After switching to Calendar: same exact records remain listed and detail opens with explicit Back.', before: async (page) => { await page.click('[data-action="set-history-view"][data-view="calendar"]'); } },
  { file: '16-history-exact-detail-mobile-dark-390.png', title: 'History exact record detail', concept: 16, section: 'states', route: '#/history', width: 390, height: 844, theme: 'dark', caption: 'Exact record detail opened from History with explicit Back to History; persistent dock stays active.', before: async (page) => { await page.click('[data-action="history-open"][data-id="hist_lower"]'); } },
  { file: '16-home-four-item-mobile-dark-390.png', title: 'Optional four-item mode + persistent History action', concept: 16, section: 'states', route: '#/home', width: 390, height: 844, theme: 'dark', extra: 'nav=four', caption: 'Optional four-item mode: Home, Train, Analytics, Plans with a persistent History header action. Five-item default remains unchanged.' },
  { file: '16-navigation-concept-b-dark-1440.png', title: 'Navigation — alternative B (five tabs)', concept: 16, section: 'alternatives', route: '#/navigation', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Concept B keeps the five-item default and groups optional Fuel/Coach entry points in a Home module hub; no sixth tab.', before: async (page) => { await page.click('[data-action="set-nav-concept"][data-concept="B"]'); } },
  { file: '16-navigation-concept-c-dark-1440.png', title: 'Navigation — alternative C (modular dock)', concept: 16, section: 'alternatives', route: '#/navigation', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Concept C keeps the five-item default with Analytics-led nutrition and coaching discovery.', before: async (page) => { await page.click('[data-action="set-nav-concept"][data-concept="C"]'); } },

  // ---- Supporting surfaces / alternatives ----------------------------------
  { file: 'alt-alternatives-desktop-dark-1440.png', title: 'Design alternatives overview', concept: null, section: 'alternatives', route: '#/alternatives', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Six major decisions with alternatives, rejected options and the recommended combined direction.' },
  { file: 'alt-background-options-desktop-dark-1440.png', title: 'Home background treatment options', concept: null, section: 'alternatives', route: '#/home-background-options', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Same synthetic backdrop as full-bleed hero, contained card and subtle top wash.' },
  { file: 'alt-desktop-food-dark-1440.png', title: 'Desktop food diary (M2 surface)', concept: null, section: 'supporting', route: '#/desktop-food', width: 1440, height: 900, theme: 'dark', fullPage: true, caption: 'Two-pane desktop diary with macro summary, water, favourites and Coach note.' },
  { file: 'alt-desktop-food-light-1440.png', title: 'Desktop food diary — Light', concept: null, section: 'themes', route: '#/desktop-food', width: 1440, height: 900, theme: 'light', fullPage: true, caption: 'Light desktop food diary.' },
  { file: 'alt-alternatives-mobile-dark-390.png', title: 'Design alternatives — mobile reflow', concept: null, section: 'alternatives', route: '#/alternatives', width: 390, height: 844, theme: 'dark', fullPage: true, caption: 'Decisions overview reflows to one column on a phone.' }
];

async function createComparisonSheet(browser, fileName, title, description, items, columns = 2) {
  const { page, context, errors } = await freshPage(browser);
  const cells = items.map((item) => `<figure${item.span ? ` style="grid-column: span ${item.span}"` : ''}>
      <img src="/${item.file}" alt="${escapeAttr(item.alt || item.label)}">
      <figcaption><strong>${escapeHtml(item.label)}</strong>${item.note ? `<span>${escapeHtml(item.note)}</span>` : ''}</figcaption>
    </figure>`).join('');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><base href="${BASE}/"><style>
    *{box-sizing:border-box}body{margin:0;background:#0c1110;color:#e9f2ee;font:14px/1.45 system-ui,-apple-system,sans-serif;padding:22px}
    h1{font-size:1.35rem;margin:0 0 4px;letter-spacing:-.02em}p{margin:0 0 16px;color:#9fb3ac;font-size:.78rem;max-width:100ch}
    .grid{display:grid;grid-template-columns:repeat(${columns},minmax(0,1fr));gap:14px;align-items:start}
    figure{margin:0;background:#131a18;border:1px solid #293832;border-radius:12px;overflow:hidden;min-width:0}
    img{display:block;width:100%;height:auto;background:#0a0e0d}
    figcaption{padding:8px 10px 10px;display:grid;gap:2px;font-size:.78rem}figcaption strong{color:#e9f2ee}figcaption span{color:#9fb3ac;font-size:.7rem}
  </style></head><body><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p><div class="grid">${cells}</div></body></html>`;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.waitForFunction(() => [...document.images].every((img) => img.complete && img.naturalWidth > 0), { timeout: 8000 });
  await page.waitForTimeout(120);
  const file = path.join(GALLERY, fileName);
  await page.screenshot({ path: file, fullPage: true });
  if (errors.length) throw new Error(`Comparison sheet error: ${errors.join('; ')}`);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  manifest.comparisonSheets.push({ file: `${DESIGN}/gallery/${fileName}`, title, description, columns, width: 1440, height, bytes: statSync(file).size });
  await context.close();
}
function escapeHtml(value) { return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function escapeAttr(value) { return escapeHtml(value).replace(/"/g, '&quot;'); }

async function buildComparisonSheets(browser) {
  const D = DESIGN;
  await createComparisonSheet(browser, 'comparison-current-vs-proposed.png', 'Current 0.42.1 vs proposed 0.43.0 concepts', 'Left: committed 0.42.1 candidate captures (synthetic data). Right: isolated 0.43.0 M0 prototype. The proposed direction keeps Studio and adds progressive Fuel, Coach, personalisation and desktop structure.', [
    { file: `${D}/../athlete-dashboard-0.42.1/gallery/d/d-home-390-dark.webp`, label: '0.42.1 candidate · Home (390 dark)', note: 'Current frozen PR #48 candidate capture.' },
    { file: `${D}/gallery/01-home-mobile-dark-390.png`, label: '0.43.0 proposal · Home (390 dark)', note: 'Refined personal Home with optional Fuel and Coach cards; Today decision remains first.' },
    { file: `${D}/../athlete-dashboard-0.42.1/gallery/d/d-settings-390-dark.webp`, label: '0.42.1 candidate · Settings (390 dark)', note: 'Existing Settings 4.0 structure preserved.' },
    { file: `${D}/gallery/15-appearance-mobile-dark-390.png`, label: '0.43.0 proposal · Appearance (390 dark)', note: 'Extends the shipped Studio 3.0 appearance model with contrast readout, background and launcher previews.' }
  ], 2);
  await createComparisonSheet(browser, 'comparison-themes-home.png', 'Home appearance modes', 'Studio Light, Studio dark, AMOLED black and a user accent (Violet) using the same content and layout. Contrast is derived, not hand-picked per screen.', [
    { file: `${D}/gallery/01-home-mobile-dark-390.png`, label: 'Studio dark', note: 'Default warm charcoal + teal.' },
    { file: `${D}/gallery/01-home-mobile-light-390.png`, label: 'Studio Light', note: 'Warm paper surfaces; same semantic statuses.' },
    { file: `${D}/gallery/01-home-mobile-black-390.png`, label: 'AMOLED black', note: 'True black background with raised charcoal surfaces.' },
    { file: `${D}/gallery/01-home-mobile-violet-390.png`, label: 'Violet accent', note: 'Derived contrast-safe accent text and action fill.' }
  ], 4);
  await createComparisonSheet(browser, 'comparison-responsive-dashboard.png', 'Desktop dashboard across screen sizes', 'The same dashboard at 768 tablet, 1024 laptop, 1440 desktop and 1920 wide desktop. Content stays bounded; no stretched cards at wide widths. (2560 capture is also in the gallery.)', [
    { file: `${D}/gallery/03-desktop-dashboard-dark-768.png`, label: '768 px · tablet', note: 'Sidebar collapses; single/two-column flow.' },
    { file: `${D}/gallery/03-desktop-dashboard-dark-1024.png`, label: '1024 px · small laptop', note: 'Condensed rail with responsive panels.' },
    { file: `${D}/gallery/03-desktop-dashboard-dark-1440.png`, label: '1440 px · desktop', note: 'Persistent sidebar + 12-column grid.' },
    { file: `${D}/gallery/03-desktop-dashboard-dark-1920.png`, label: '1920 px · wide desktop', note: 'Bounded content width with quiet margins.' }
  ], 2);
  await createComparisonSheet(browser, 'comparison-text-200.png', '200% text enlargement stress', 'Real 200% root text on Home, food diary and appearance settings. Controls wrap; macro rows and swatch grids reflow; nothing is clipped or horizontally scrolled.', [
    { file: `${D}/gallery/01-home-mobile-dark-390.png`, label: 'Home · 100%', note: '390 px.' },
    { file: `${D}/gallery/01-home-mobile-dark-390-text200.png`, label: 'Home · 200%', note: 'True root text doubled.' },
    { file: `${D}/gallery/06-food-mobile-dark-390.png`, label: 'Food diary · 100%', note: '390 px.' },
    { file: `${D}/gallery/06-food-mobile-dark-390-text200.png`, label: 'Food diary · 200%', note: 'Labels wrap, rows stack.' },
    { file: `${D}/gallery/15-appearance-mobile-dark-390.png`, label: 'Appearance · 100%', note: '390 px.' },
    { file: `${D}/gallery/15-appearance-mobile-dark-390-text200.png`, label: 'Appearance · 200%', note: 'Swatches and launcher icons reflow.' }
  ], 2);
}

function renderGalleryIndex() {
  const captures = manifest.captures;
  const byConcept = (id) => captures.filter((c) => c.concept === id);
  const section = (id, title, description, items) => {
    if (!items.length) return '';
    const cards = items.map((c) => {
      const rel = c.file.replace(`${DESIGN}/gallery/`, '');
      return `<figure class="shot"><a href="${rel}" target="_blank" rel="noopener"><img loading="lazy" src="${rel}" alt="${escapeAttr(c.title)}"></a>
        <figcaption><strong>${escapeHtml(c.title)}</strong><span>${escapeHtml(c.caption || '')}</span>
        <small>${escapeHtml(c.file.replace(`${DESIGN}/gallery/`, ''))} · ${c.width}px · ${escapeHtml(c.theme)}${c.textScale === 200 ? ' · 200% text' : ''} · ${(c.bytes / 1024).toFixed(0)} KB</small></figcaption></figure>`;
    }).join('');
    return `<section id="${id}"><h2>${escapeHtml(title)}</h2><p class="lead">${escapeHtml(description)}</p><div class="grid">${cards}</div></section>`;
  };
  const conceptSections = manifest.concepts.map((concept) => {
    const items = byConcept(concept.id);
    const hints = {
      1: 'Refined Home keeps the Today decision first and adds an optional Fuel card, Coach note, quick actions and week rail.',
      2: 'Personal photo background is bounded to the hero; dimming, blur, focus, remove and restore stay one tap away.',
      3: 'Desktop dashboard uses a persistent sidebar and 12-column grid without stretching or crowding.',
      4: 'Desktop calendar adds seven-day scheduling, filters, day detail and keyboard/accessible move alternatives.',
      5: 'Plan → Week → Day editor keeps one draft transaction and protects active workout snapshots.',
      6: 'Nutrition diary prioritises remaining energy, macros and quick logging; optional and hideable.',
      7: 'Search and barcode both preserve provenance, offline behaviour and explicit online consent.',
      8: 'Recipes compute per serving and per 100 g from ingredients and cooked weight; past diary values never change.',
      9: 'Nutrition analytics distinguish logged observations, gaps and estimates with confidence.',
      10: 'Daily coaching explains what, why, evidence, confidence, missing data and alternatives; actions are reversible.',
      11: 'Weekly review summarises completion, load, coverage, suggestions and next week.',
      12: 'Self-hosting stays optional: Docker Compose, SQLite, HTTPS/WebAuthn rules and verified backups.',
      13: 'Device pairing and sync status show what moved, pending work, protected active training and recovery.',
      14: 'Conflicts preserve both candidates and require an explicit choice; active workouts are protected.',
      15: 'Appearance extends Studio 3.0 with contrast readout, seasonal control, backgrounds and launcher icons.',
      16: 'Integrated navigation compares three dock concepts and recommends four destinations plus contextual modules.'
    };
    return `<section id="concept-${concept.id}"><h2>Concept ${concept.id} — ${escapeHtml(concept.title)}</h2><p class="lead">${escapeHtml(hints[concept.id] || '')}</p>
      <div class="grid">${items.map((c) => `<figure class="shot"><a href="${c.file.replace(`${DESIGN}/gallery/`, '')}" target="_blank" rel="noopener"><img loading="lazy" src="${c.file.replace(`${DESIGN}/gallery/`, '')}" alt="${escapeAttr(c.title)}"></a><figcaption><strong>${escapeHtml(c.title)}</strong><span>${escapeHtml(c.caption || '')}</span><small>${c.width}px · ${escapeHtml(c.theme)}${c.textScale === 200 ? ' · 200% text' : ''}${c.fullPage ? ' · full page' : ''} · ${(c.bytes / 1024).toFixed(0)} KB</small></figcaption></figure>`).join('')}</div></section>`;
  }).join('\n');
  const sheets = manifest.comparisonSheets.map((s) => `<figure class="sheet"><a href="${s.file.replace(`${DESIGN}/gallery/`, '')}" target="_blank" rel="noopener"><img loading="lazy" src="${s.file.replace(`${DESIGN}/gallery/`, '')}" alt="${escapeAttr(s.title)}"></a><figcaption><strong>${escapeHtml(s.title)}</strong><span>${escapeHtml(s.description)}</span><small>${s.width}px · ${(s.bytes / 1024).toFixed(0)} KB</small></figcaption></figure>`).join('');
  const allCount = captures.length;
  const totalBytes = captures.reduce((sum, c) => sum + c.bytes, 0) + manifest.comparisonSheets.reduce((sum, s) => sum + s.bytes, 0);
  const missing = manifest.concepts.filter((c) => byConcept(c.id).length === 0);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>OpenHybrid 0.43.0 — M0 visual evidence gallery</title>
<style>
  *{box-sizing:border-box}html{color-scheme:dark}
  body{margin:0;background:#0b100f;color:#eaf2ee;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
  main{max-width:1800px;margin:0 auto;padding:26px 18px 70px}
  h1{margin:0 0 6px;font-size:clamp(1.7rem,3vw,2.5rem);letter-spacing:-.04em}
  h2{margin:0 0 6px;font-size:1.22rem;letter-spacing:-.02em}
  .lead{margin:0 0 14px;color:#9fb3ac;font-size:.82rem;max-width:120ch}
  .meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;margin:14px 0}
  .meta div{border:1px solid #25352f;border-radius:10px;background:#111a17;padding:8px 10px;font-size:.75rem;color:#9fb3ac}
  .meta strong{display:block;color:#eaf2ee;font-size:.8rem}
  .note{border-left:3px solid #3dd6b4;background:#111a17;border-radius:0 10px 10px 0;padding:8px 12px;color:#b9cbc4;font-size:.78rem;margin:12px 0}
  nav{display:flex;flex-wrap:wrap;gap:6px 12px;padding:10px 0;margin:14px 0 8px;border-block:1px solid #25352f}
  nav a{color:#6fe0c1;text-decoration:none;font-size:.76rem;font-weight:650;min-height:32px;display:inline-flex;align-items:center}
  section{margin:34px 0 44px;scroll-margin-top:12px}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px;align-items:start}
  figure{margin:0;min-width:0;background:#111a17;border:1px solid #25352f;border-radius:12px;overflow:hidden}
  figure.shot img{display:block;width:100%;height:auto;background:#070b0a}
  figcaption{padding:8px 10px 10px;display:grid;gap:3px;font-size:.76rem}
  figcaption strong{color:#eaf2ee;font-size:.78rem}
  figcaption span{color:#9fb3ac;font-size:.69rem;line-height:1.4}
  figcaption small{color:#748880;font-size:.64rem;overflow-wrap:anywhere}
  .sheet-grid{display:grid;grid-template-columns:1fr;gap:16px}
  figure.sheet img{display:block;width:100%;height:auto;background:#070b0a}
  footer{margin-top:40px;padding-top:14px;border-top:1px solid #25352f;color:#8da39b;font-size:.76rem}
  code{font-size:.74rem}
</style></head><body><main>
  <h1>OpenHybrid 0.43.0 — M0 visual evidence gallery</h1>
  <p class="lead">Real Chromium captures of the isolated 0.43.0 M0 design prototype using deterministic synthetic data only. This gallery can be reviewed entirely offline without starting the development environment. No production file, schema, service worker or frozen 0.42.1 candidate was changed.</p>
  <div class="meta">
    <div><strong>${allCount} prototype captures</strong>${manifest.comparisonSheets.length} comparison sheets · ${(totalBytes / 1024 / 1024).toFixed(1)} MiB evidence</div>
    <div><strong>16 / 16 required concepts</strong>${missing.length ? `Missing: ${missing.map((c) => c.id).join(', ')}` : 'Every required visual concept has at least one real capture.'}</div>
    <div><strong>Widths validated</strong>320 · 360 · 390 · 412 · 768 · 1024 · 1280 · 1440 · 1920 · 2560 px plus 200% text</div>
    <div><strong>Synthetic data only</strong>No real athlete, health, GPS, nutrition, credentials or server data. Non-routable example hostnames.</div>
  </div>
  <div class="note"><strong>Recommended direction:</strong> four mobile destinations plus contextual Fuel and Coach modules; deliberate desktop sidebar; personal photo hero with contrast controls; deterministic local coaching; optional entity-based self-hosted sync with explicit conflict resolution; bundled/offline-first nutrition data with consented online lookup. See <a href="../README.md" style="color:#6fe0c1">the M0 documentation index</a> and <a href="../prototypes/index.html" style="color:#6fe0c1">interactive prototype launcher</a>.</div>
  <nav aria-label="Gallery sections">
    <a href="#comparisons">Comparisons &amp; alternatives</a>
    ${manifest.concepts.map((c) => `<a href="#concept-${c.id}">${c.id}. ${escapeHtml(c.title)}</a>`).join('')}
  </nav>
  <section id="comparisons"><h2>Visual comparisons &amp; design alternatives</h2><p class="lead">Side-by-side comparison sheets generated from real captures, plus the alternatives overview pages. Current 0.42.1 references come from the frozen PR #48 visual gallery, not the production app on a real device.</p>
    <div class="sheet-grid">${sheets}</div>
    <h2 style="margin-top:22px">Alternatives &amp; supporting surface captures</h2>
    <div class="grid">${captures.filter((c) => !c.concept).map((c) => `<figure class="shot"><a href="${c.file.replace(`${DESIGN}/gallery/`, '')}" target="_blank" rel="noopener"><img loading="lazy" src="${c.file.replace(`${DESIGN}/gallery/`, '')}" alt="${escapeAttr(c.title)}"></a><figcaption><strong>${escapeHtml(c.title)}</strong><span>${escapeHtml(c.caption || '')}</span><small>${c.width}px · ${escapeHtml(c.theme)} · ${(c.bytes / 1024).toFixed(0)} KB</small></figcaption></figure>`).join('')}</div>
  </section>
  ${conceptSections}
  <footer>Generated by <code>scripts/athlete-os-043-capture.mjs</code> from <code>docs/design/athlete-os-0.43.0/prototypes/</code>. Machine-readable manifest: <a href="manifest.json" style="color:#6fe0c1">manifest.json</a>. Verification: <a href="../verification/interaction-checks.json" style="color:#6fe0c1">interaction checks</a> and <a href="../verification/layout-measurements.json" style="color:#6fe0c1">layout measurements</a>.</footer>
</main></body></html>`;
}

async function main() {
  if (existsSync(GALLERY)) {
    for (const name of readdirSync(GALLERY)) {
      if (name.endsWith('.png') || name.endsWith('.json')) rmSync(path.join(GALLERY, name));
    }
  } else mkdirSync(GALLERY, { recursive: true });
  const { server, port } = await startServer();
  BASE = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch();
  try {
    for (const spec of CAPTURES) await capture(browser, spec);
    await buildComparisonSheets(browser);
    // Validate required coverage before publishing the manifest/gallery.
    const missingConcepts = manifest.concepts.filter((c) => !manifest.captures.some((shot) => shot.concept === c.id));
    if (missingConcepts.length) throw new Error(`Missing concept captures: ${missingConcepts.map((c) => c.id).join(', ')}`);
    manifest.totalCaptures = manifest.captures.length;
    manifest.totalImages = manifest.captures.length + manifest.comparisonSheets.length;
    manifest.totalBytes = manifest.captures.reduce((sum, c) => sum + c.bytes, 0) + manifest.comparisonSheets.reduce((sum, s) => sum + s.bytes, 0);
    writeFileSync(path.join(GALLERY, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    writeFileSync(path.join(GALLERY, 'index.html'), renderGalleryIndex());
    console.log(`Captured ${manifest.captures.length} prototype screens and ${manifest.comparisonSheets.length} comparison sheets (${(manifest.totalBytes / 1024 / 1024).toFixed(2)} MiB).`);
    console.log(`Gallery: ${DESIGN}/gallery/index.html`);
  } finally {
    await browser.close();
    server.close();
  }
}

if (!existsSync(path.join(ROOT, 'docs/design/athlete-os-0.43.0/prototypes/data.js'))) {
  console.error('Prototype data.js not found');
  process.exit(1);
}
await main();
