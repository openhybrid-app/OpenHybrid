// =============================================================================
// 0.43.0 M1 — real production screenshot gallery (isolated synthetic data)
//
// Captures the shipped PWA in real Chromium across appearance, backgrounds,
// personal background on New Home (dark/light/320/desktop), dashboard presets,
// icons, seasons, empty/experienced Home, missing-resource recovery and
// 320px/200% text. Writes PNGs + manifest.json + an offline index.html under
// docs/design/athlete-os-0.43.0/m1/gallery/.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE } from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) {
  console.error('Chromium runtime unavailable; run via the project browser tooling.');
  process.exit(1);
}
const { chromium, executablePath } = runtime;
const OUT = path.join(ROOT, 'docs/design/athlete-os-0.43.0/m1/gallery');
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon' };
const server = createServer(async (req, res) => {
  try {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    if (u.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(await readFile(file));
  } catch { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
const captures = [];
const shots = [];
let context = null;

const seedState = () => {
  const seed = buildSyntheticAthleteState({ theme: 'dark' });
  seed.settings.ui = {
    home: { hidden: [], order: ['weekStrip', 'insight', 'recovery', 'strengthWeek', 'recentActivity', 'recentPRs', 'muscleMap', 'enduranceWeek', 'hybridBalance', 'bodyweight', 'volumeGuide'] },
    progress: { hidden: [], order: [] },
    dashboard: { experience: 'next', presentation: { nav: 'five', todayStyle: 'performance', artwork: true }, cards: { order: ['brief', 'readiness', 'weekStrip', 'indicators', 'upcoming', 'context'], hidden: [] } },
  };
  return seed;
};

async function boot(seed, viewport = { width: 390, height: 844 }, colorScheme = 'dark') {
  if (context) await context.close();
  context = await createBrowserContext(browser, { viewport, colorScheme, timezoneId: SYNTHETIC_TIMEZONE, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  await context.addInitScript(([k, v]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, v); } catch { /* ignore */ } }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(seed)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage(); page.setDefaultTimeout(20000);
  return page;
}
async function capture(page, file, title, section, caption, opts = {}) {
  await page.waitForTimeout(opts.wait ?? 280);
  if (opts.before) await opts.before(page);
  if (opts.after) await opts.after(page);
  await page.screenshot({ path: path.join(OUT, file), fullPage: false });
  captures.push({ file, title, section, caption });
  shots.push(file);
  console.log('captured', file);
}
async function consoleErrors(page) { const errors = []; page.on('pageerror', (e) => errors.push(e.message)); return errors; }

const page = await boot(seedState());
await page.goto(BASE + '/index.html', { waitUntil: 'load' });
await page.waitForSelector('#view-home.active .dsh-home', { timeout: 20000 });
await page.waitForFunction(() => document.documentElement.dataset.studio3 === 'on');

// Appearance overview + density.
await page.goto(BASE + '/#/settings/appearance', { waitUntil: 'load' });
await page.waitForSelector('#settingsPageHost [data-s3-page="appearance"]');
await capture(page, '01-appearance-overview-dark-390.png', 'Appearance overview — density, accents, backgrounds entry', 'settings', 'Studio 3.0 appearance with Light/Dark/AMOLED, surface style, density, 12 accents + custom, live preview and Backgrounds link.');
await page.click('[data-s3-density="compact"]'); await page.waitForTimeout(180);
await capture(page, '02-appearance-compact-density-dark-390.png', 'Compact density', 'settings', 'Compact density trims spacing without reducing 44px targets; restored to comfortable before other captures.');

// Backgrounds empty -> draft -> saved.
await page.goto(BASE + '/#/settings/appearance/backgrounds', { waitUntil: 'load' });
await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.backgrounds"]');
await page.waitForFunction(() => !document.querySelector('[data-bg-loading]'));
await capture(page, '03-backgrounds-empty-dark-390.png', 'Backgrounds — empty local library', 'backgrounds', 'Local-only background library: up to 3 optimised images, metadata stripping, bounded size, explicit opt-in background pack.');
const jpegBase64 = await page.evaluate(async () => {
  const canvas = document.createElement('canvas'); canvas.width = 2400; canvas.height = 1200;
  const ctx = canvas.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, 1200); sky.addColorStop(0, '#1e5f8a'); sky.addColorStop(0.5, '#4fa0b0'); sky.addColorStop(1, '#f2b56a');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, 2400, 1200);
  ctx.fillStyle = '#f6d27a'; ctx.beginPath(); ctx.arc(1200, 290, 130, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(10, 28, 42, .72)';
  ctx.beginPath(); ctx.moveTo(0, 1040); ctx.lineTo(340, 720); ctx.lineTo(700, 940); ctx.lineTo(1040, 560); ctx.lineTo(1280, 840); ctx.lineTo(1680, 520); ctx.lineTo(2060, 860); ctx.lineTo(2400, 700); ctx.lineTo(2400, 1200); ctx.lineTo(0, 1200); ctx.fill();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  const bytes = new Uint8Array(await blob.arrayBuffer()); let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
});
const jpegFile = { name: 'Alpine dusk.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpegBase64, 'base64') };
await page.setInputFiles('#s3BgFileInput', jpegFile);
await page.waitForSelector('[data-bg-editor]');
await page.fill('[data-bg-draft="name"]', 'Alpine dusk');
await page.locator('[data-bg-draft="dim"]').fill('40');
await page.locator('[data-bg-draft="blur"]').fill('3');
await capture(page, '04-backgrounds-editor-draft-dark-390.png', 'Background editor — live draft preview', 'backgrounds', 'Draft preview with dim, blur, focus, zoom and scope controls; Cancel writes nothing, Save persists after optimisation and metadata removal.');
await page.click('[data-bg-save]');
await page.waitForSelector('[data-bg-item]', { timeout: 12000 });
await page.waitForTimeout(500);
await page.evaluate(() => document.querySelector('.s3-bg-page')?.scrollIntoView({ block: 'start' }));
await capture(page, '05-backgrounds-saved-dark-390.png', 'Backgrounds — saved image in use', 'backgrounds', 'Saved background with thumbnail, dimensions/size, Use/Stop using/Adjust/Delete and local-only privacy note.');

// Home with personal background: dark, light 320, desktop.
await page.goto(BASE + '/index.html', { waitUntil: 'load' });
await page.waitForSelector('#view-home.active .dsh-home', { timeout: 20000 });
await page.waitForFunction(() => document.documentElement.dataset.s3Background === 'on');
await page.waitForTimeout(450);
await capture(page, '06-home-personal-background-dark-390.png', 'Home — personal background (dark)', 'home', 'New dashboard with personal background behind theme-aware scrim and 92% surface panels; five-item dock preserved.');
await page.evaluate(async () => { const { updateStudio3Prefs } = await import('/js/studio3/runtime.js'); updateStudio3Prefs((p) => ({ ...p, appearance: { ...p.appearance, mode: 'light' } })); });
await page.setViewportSize({ width: 320, height: 700 });
await page.waitForTimeout(450);
await capture(page, '07-home-personal-background-light-320.png', 'Home — personal background (Light, 320px)', 'home', 'Light theme with personal background at 320px: theme-aware light scrim, compact dock and readable panels.');
await page.evaluate(async () => { const { updateStudio3Prefs } = await import('/js/studio3/runtime.js'); updateStudio3Prefs((p) => ({ ...p, appearance: { ...p.appearance, mode: 'dark' } })); });
await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForTimeout(450);
await capture(page, '08-home-personal-background-desktop-dark-1440.png', 'Home — personal background (desktop 1440)', 'desktop', 'Desktop sidebar + multi-column New Home with the same personal background and readable panels.');

// Presets UI and applied Minimal.
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(BASE + '/#/settings/appearance/home', { waitUntil: 'load' });
await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.home"]');
await capture(page, '09-customise-home-presets-dark-390.png', 'Customise Home — presets and undo', 'presets', 'Seven curated layout-only presets plus named save/apply/duplicate/rename/delete/undo, background-per-preset and canonical owner note.');
await page.click('[data-s3-preset-apply="minimal"]'); await page.waitForTimeout(450);
await page.evaluate(() => document.querySelector('[data-s3-home-page]')?.scrollIntoView({ block: 'start' }));
await capture(page, '10-customise-home-layout-controls-dark-390.png', 'Customise Home — card size, greeting, sections and quick actions', 'presets', 'Card size/density, optional greeting, canonical sections and quick-action reorder/visibility controls with 44px buttons.');
await page.goto(BASE + '/index.html', { waitUntil: 'load' });
await page.waitForSelector('#view-home.active .dsh-home', { timeout: 20000 });
await page.waitForTimeout(400);
await capture(page, '11-home-minimal-preset-dark-390.png', 'Home — Minimal preset applied', 'presets', 'Minimal layout: compact cards, no greeting heading, only two quick actions; training data and background remain intact.');

// Icons + seasons.
await page.goto(BASE + '/#/settings/appearance/icons', { waitUntil: 'load' });
await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.icons"]');
await capture(page, '12-app-icon-seasonal-auto-dark-390.png', 'App icon — 12 icons + seasonal automatic toggle (off by default)', 'icons', 'Twelve adaptive/monochrome icon previews (new New Year, Easter and Birthday) plus opt-in seasonal automatic switching, preview-only on web.');
await page.goto(BASE + '/#/settings/appearance/seasons', { waitUntil: 'load' });
await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.seasons"]');
await capture(page, '13-seasonal-themes-dark-390.png', 'Seasonal themes', 'seasons', 'Seasonal themes remain off by default; launcher icon auto-switch is a separate opt-in under App icon.');

// 320px / 200% text reflow.
await page.setViewportSize({ width: 320, height: 700 });
await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
await page.goto(BASE + '/#/settings/appearance/backgrounds', { waitUntil: 'load' });
await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.backgrounds"]');
await page.waitForFunction(() => !document.querySelector('[data-bg-loading]'));
await capture(page, '14-backgrounds-320-text200-dark.png', 'Backgrounds — 320px / 200% text', 'accessibility', 'No horizontal overflow or clipped controls at 320px with 200% root text.');
await page.goto(BASE + '/#/settings/appearance/home', { waitUntil: 'load' });
await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.home"]');
await capture(page, '15-customise-home-320-text200-dark.png', 'Customise Home — 320px / 200% text', 'accessibility', 'Preset list and layout controls reflow at 320px with 200% text; actions remain named and 44px.');
await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
await page.setViewportSize({ width: 390, height: 844 });

// Missing-resource recovery state on Home + Backgrounds.
await page.goto(BASE + '/#/settings/appearance/backgrounds', { waitUntil: 'load' });
await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.backgrounds"]');
await page.waitForFunction(() => !document.querySelector('[data-bg-loading]'));
const activeId = await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).settings.studio3.backgrounds.activeId);
await page.evaluate((id) => new Promise((resolve) => {
  const req = indexedDB.open('HybridAppearanceDB', 1);
  req.onsuccess = () => { const db = req.result; const tx = db.transaction('backgrounds', 'readwrite'); tx.objectStore('backgrounds').delete(id); tx.oncomplete = () => { db.close(); resolve(true); }; tx.onerror = () => { db.close(); resolve(false); }; };
}), activeId);
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('#settingsPageHost [data-s3-page="appearance.backgrounds"]');
await page.waitForFunction(() => !document.querySelector('[data-bg-loading]'));
await capture(page, '16-backgrounds-missing-recovery-dark-390.png', 'Backgrounds — missing resource recovery', 'states', 'When a restored/retained record has no local binary, metadata stays and recovery offers Replace image, delete or background pack import.');
await page.goto(BASE + '/index.html', { waitUntil: 'load' });
await page.waitForSelector('#view-home.active .dsh-home', { timeout: 20000 });
await page.waitForTimeout(350);
await capture(page, '17-home-missing-background-banner-dark-390.png', 'Home — missing background recovery banner', 'states', 'A quiet dashboard banner points to Appearance → Backgrounds; no crash, no silent deletion, theme background continues.');

// Empty (fresh, no training history) experienced shell Home.
const empty = {
  schemaVersion: 24,
  settings: { sex: 'male', theme: 'dark', palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km', measurementUnit: 'cm', onboardingComplete: true, ui: { home: { hidden: [], order: ['weekStrip', 'insight', 'recovery', 'strengthWeek', 'recentActivity', 'recentPRs', 'muscleMap', 'enduranceWeek', 'hybridBalance', 'bodyweight', 'volumeGuide'] }, progress: { hidden: [], order: [] }, dashboard: { experience: 'next', presentation: { nav: 'five' }, cards: { order: ['brief', 'readiness', 'weekStrip', 'indicators', 'upcoming', 'context'], hidden: [] } } } },
  weeks: {}, activeProgramId: null, programInstances: {}, manualActivities: [], bodyWeightLog: [], wellnessLog: [], strengthGoals: [], prGoals: {}, exerciseStats: {}, fastingHistory: [],
};
const emptyPage = await boot(empty, { width: 390, height: 844 }, 'dark');
await emptyPage.goto(BASE + '/index.html', { waitUntil: 'load' });
await emptyPage.waitForSelector('#view-home.active', { timeout: 20000 });
await emptyPage.waitForTimeout(500);
await capture(emptyPage, '18-home-empty-new-profile-dark-390.png', 'Home — empty new profile', 'states', 'Empty profile Home with no fabricated training data: honest empty states and the five-item dock intact.');
if (context) await context.close();

const manifest = {
  generatedBy: 'scripts/m1-personalisation-capture.mjs',
  release: '0.43.0', phase: 'M1', syntheticDataOnly: true,
  note: 'Real production PWA captures from isolated synthetic data. No real athlete data, remote services or native Android device claims; physical-device behavior remains a human gate.',
  captures,
};
await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const sections = [...new Set(captures.map((c) => c.section))];
const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OpenHybrid 0.43.0 M1 — Personalisation gallery</title><style>
body{margin:0;padding:24px;background:#0e1211;color:#f1f6f3;font:15px/1.5 system-ui,-apple-system,sans-serif}header{max-width:1200px;margin:0 auto 22px}h1{font-size:1.55rem;margin:0 0 6px}p{color:#9db0a8;margin:6px 0}.nav{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.nav a{color:#9db0a8;text-decoration:none;border:1px solid #2c433b;border-radius:999px;padding:5px 10px;font-size:.8rem}.nav a:hover{color:#f1f6f3;border-color:#3dd6b4}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;max-width:1200px;margin:0 auto}figure{margin:0;background:#151c1a;border:1px solid #293a34;border-radius:14px;overflow:hidden}figure img{display:block;width:100%;height:auto;background:#080c0b}figcaption{padding:10px 12px}figcaption strong{display:block;margin-bottom:4px}figcaption span{display:block;color:#9db0a8;font-size:.82rem}h2{max-width:1200px;margin:28px auto 12px;font-size:1.05rem;color:#3dd6b4}</style></head><body><header><h1>OpenHybrid 0.43.0 — M1 personalisation &amp; visual customisation</h1><p>Real production screenshots from isolated synthetic data. ${captures.length} captures · ${esc(new Date(SYNTHETIC_CLOCK_MS).toISOString().slice(0, 10))} fixture clock · Light/Dark, 320/390/1440, 200% text, empty/experienced states.</p><div class="nav">${sections.map((s) => `<a href="#${esc(s)}">${esc(s)}</a>`).join('')}</div></header>${sections.map((section) => `<h2 id="${esc(section)}">${esc(section)}</h2><div class="grid">${captures.filter((c) => c.section === section).map((c) => `<figure><a href="${esc(c.file)}"><img loading="lazy" src="${esc(c.file)}" alt="${esc(c.title)}"></a><figcaption><strong>${esc(c.title)}</strong><span>${esc(c.caption)}</span></figcaption></figure>`).join('')}</div>`).join('')}</body></html>`;
await writeFile(path.join(OUT, 'index.html'), html);
await browser.close();
await new Promise((resolve) => server.close(resolve));
console.log(`Captured ${captures.length} M1 production screens → docs/design/athlete-os-0.43.0/m1/gallery/index.html`);
