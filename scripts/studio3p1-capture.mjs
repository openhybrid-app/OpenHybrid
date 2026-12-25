// @ts-check
// =============================================================================
// STUDIO 3.0 — Phase B.1 evidence capture (curated)
//
//   node scripts/studio3p1-capture.mjs [--skip-sheets]
//
// Writes ONLY under docs/design/studio-3.0/phase-b.1/. Reads (never modifies)
// preserved 0.39.0 baseline and Phase B evidence for three-way comparisons.
// Synthetic prototype data and local assets only; no network uploads.
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveChromium } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs/design/studio-3.0');
const PB1 = path.join(DOCS, 'phase-b.1');
const SHOTS = path.join(PB1, 'screenshots');
const SHEETS = path.join(PB1, 'sheets');
const EVIDENCE = path.join(PB1, 'evidence');
const skipSheets = process.argv.includes('--skip-sheets');
const GENERATED = '2026-12-25';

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
    const ext = path.extname(file).toLowerCase();
    if (ext === '.png' || ext === '.jpg') { const info = await stat(file); if (info.size > 80 * 1024 * 1024) throw new Error('too large'); }
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'no-store' });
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

await mkdir(SHOTS, { recursive: true });
await mkdir(SHEETS, { recursive: true });
await mkdir(EVIDENCE, { recursive: true });

const failures = [];
const shots = [];
const sheets = [];

const p1 = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, colorScheme: 'light', reducedMotion: 'reduce' });
const p2 = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'light', reducedMotion: 'reduce' });
p1.setDefaultTimeout(9000); p2.setDefaultTimeout(9000);
let pageErrors = [];
for (const pg of [p1, p2]) pg.on('pageerror', (e) => pageErrors.push(e.message.split('\n')[0]));

function rel(abs) { return path.relative(PB1, abs).split(path.sep).join('/'); }
function refUrl(abs) { return `${BASE}/${path.relative(ROOT, abs).split(path.sep).join('/')}`; }
async function exists(abs) { try { await stat(abs); return true; } catch { return false; } }

async function shot({ category, name, params = {}, vp = '390x844', dsf = 1, colorScheme = 'light', role = 'screenshot' }) {
  const pg = dsf === 2 ? p2 : p1;
  const [w, h] = vp.split('x').map(Number);
  await pg.setViewportSize({ width: w, height: h });
  if (typeof pg.emulateMedia === 'function') await pg.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
  pageErrors = [];
  const q = new URLSearchParams({ embed: '1', freeze: '1', concept: 'performance-teal', screen: 'home', theme: 'dark', vp, athlete: 'populated', scenario: 'normal', ...params });
  await pg.goto(`${BASE}/prototype/studio3/index.html?${q.toString()}`, { waitUntil: 'load' });
  await pg.waitForFunction(() => window.__studio3Ready === true, null, { timeout: 12000 });
  await pg.waitForTimeout(30);
  const out = path.join(SHOTS, category, `${name}.png`);
  await mkdir(path.dirname(out), { recursive: true });
  await pg.screenshot({ path: out });
  const m = await pg.evaluate(() => {
    const app = document.querySelector('.pf-app'); const sc = document.querySelector('.pf-scroll');
    return { sw: sc ? sc.scrollWidth : 0, cw: sc ? sc.clientWidth : 0, h1: app ? app.querySelectorAll('h1').length : 0, theme: app?.getAttribute('data-theme') || null, accent: app?.getAttribute('data-accent') || null, season: app?.getAttribute('data-season') || null, surface: app?.getAttribute('data-surface-style') || null };
  });
  const entry = { role, category, file: rel(out), ...params, screen: params.screen || 'home', viewport: vp, width: w, height: h, deviceScaleFactor: dsf, colorScheme, rendered: m, pageErrors: pageErrors.slice(), generated: GENERATED };
  shots.push(entry);
  if (m.sw > m.cw + 1) failures.push(`${category}/${name}: horizontal overflow ${m.sw - m.cw}px`);
  if (m.h1 !== 1) failures.push(`${category}/${name}: expected 1 h1, found ${m.h1}`);
  if (pageErrors.length) failures.push(`${category}/${name}: page errors ${pageErrors.join('; ')}`);
  return entry;
}

// ── 1. Core screens: 390 and 412, high-res DP2, dark + light ───────────────
console.log('— Core 390/412 @2x dark/light —');
for (const screen of ['home', 'train', 'active', 'progress', 'plans']) {
  for (const theme of ['dark', 'light']) {
    for (const vp of ['390x844', '412x915']) {
      await shot({ category: `core/${theme}`, name: `${screen}-${vp}`, params: { screen, theme }, vp, dsf: 2 });
    }
  }
}

// ── 2. Extended screens incl. four new B.1 screens (dark 390) ──────────────
console.log('— Extended screens —');
const EXT = ['history', 'strength-detail', 'running-detail', 'library', 'exercise-detail', 'finish', 'run-live', 'share', 'program-editor', 'recovery', 'recovery-metric', 'checkin', 'settings', 'profile', 'connected', 'backup', 'onboarding', 'components', 'appearance', 'home-customise', 'icons', 'seasons'];
for (const screen of EXT) await shot({ category: 'extended/dark', name: `${screen}-390x844`, params: { screen, theme: 'dark' }, role: 'extended' });
for (const screen of ['appearance', 'home-customise', 'icons', 'seasons']) await shot({ category: 'extended/light', name: `${screen}-390x844`, params: { screen, theme: 'light' }, role: 'extended' });
await shot({ category: 'personalisation', name: 'appearance-black-390x844', params: { screen: 'appearance', theme: 'black' }, dsf: 2, role: 'personalisation' });
await shot({ category: 'personalisation', name: 'appearance-system-light-390x844', params: { screen: 'appearance', theme: 'light', appearance: 'system' }, colorScheme: 'light', role: 'personalisation' });

// ── 3. Colour gallery: 12 named accents + extreme custom colours ───────────
console.log('— Colour gallery —');
const ACCENTS = ['teal', 'blue', 'violet', 'sunset', 'crimson', 'forest', 'rose', 'amber', 'ice', 'indigo', 'lime', 'mono'];
for (const accent of ACCENTS) await shot({ category: 'colours/accents', name: `${accent}-home-390x844`, params: { screen: 'home', theme: 'dark', accent }, role: 'colour' });
const EXTREMES = ['#ffffff', '#000000', '#ffff00', '#ff0000', '#00ff00', '#0000ff', '#7f7f7f', '#123456'];
for (const hex of EXTREMES) {
  for (const theme of ['light', 'dark', 'black']) {
    await shot({ category: 'colours/custom', name: `${hex.slice(1)}-${theme}-appearance-390x844`, params: { screen: 'appearance', theme, accent: 'custom', custom: hex }, role: 'colour' });
  }
}
for (const surface of ['neutral', 'tinted']) {
  await shot({ category: 'colours/surfaces', name: `${surface}-appearance-390x844`, params: { screen: 'appearance', theme: 'dark', accent: 'violet', surface }, role: 'colour' });
}

// ── 4. App icon gallery ────────────────────────────────────────────────────
console.log('— Icon gallery —');
const ICONS = ['original', 'studio', 'midnight', 'arctic', 'signature-teal', 'performance-blue', 'stealth', 'christmas', 'halloween'];
for (const icon of ICONS) {
  await shot({ category: 'icons', name: `${icon}-icons-390x844`, params: { screen: 'icons', theme: 'dark', icon }, role: 'icon' });
}

// ── 5. Seasonal before/after ────────────────────────────────────────────────
console.log('— Seasonal gallery —');
for (const season of ['christmas', 'halloween', 'newyear', 'easter', 'birthday']) {
  await shot({ category: 'seasons', name: `${season}-home-dark-390x844`, params: { screen: 'home', theme: 'dark', season, seasonMode: 'on' }, role: 'season' });
}
await shot({ category: 'seasons', name: 'christmas-home-light-390x844', params: { screen: 'home', theme: 'light', season: 'christmas', seasonMode: 'on' }, role: 'season' });
await shot({ category: 'seasons', name: 'christmas-home-dark-festive-390x844', params: { screen: 'home', theme: 'dark', season: 'christmas', seasonMode: 'on', seasonIntensity: 'festive' }, role: 'season' });
await shot({ category: 'seasons', name: 'christmas-home-dark-no-accent-override-390x844', params: { screen: 'home', theme: 'dark', season: 'christmas', seasonMode: 'on', seasonOverride: '0' }, role: 'season' });
await shot({ category: 'seasons', name: 'seasons-normal-before-390x844', params: { screen: 'home', theme: 'dark' }, role: 'season' });

// ── 6. Active logger extras ────────────────────────────────────────────────
console.log('— Logger extras —');
await shot({ category: 'active', name: 'active-320x568', params: { screen: 'active', theme: 'dark' }, vp: '320x568', role: 'logger' });
await shot({ category: 'active', name: 'active-keyboard-390x500', params: { screen: 'active', theme: 'dark', keyboard: '1' }, vp: '390x500', role: 'logger' });
for (const sc of ['long12', 'drop', 'amrap', 'unilateral', 'timed', 'rpe']) {
  await shot({ category: 'active', name: `active-${sc}-390x844`, params: { screen: 'active', scenario: sc, theme: 'dark' }, role: 'logger' });
}

// ── 7. Home athlete states ─────────────────────────────────────────────────
console.log('— Home states —');
for (const athlete of ['empty', 'rest', 'deload', 'missed', 'returning', 'active', 'low', 'nowearable', 'completed', 'incomplete']) {
  await shot({ category: 'states', name: `home-${athlete}-390x844`, params: { screen: 'home', athlete, theme: 'dark' }, role: 'state' });
}
await shot({ category: 'states', name: 'active-home-390x844', params: { screen: 'active', athlete: 'active', theme: 'dark' }, role: 'state' });

// ── 8. Desktop / tablet ────────────────────────────────────────────────────
console.log('— Desktop / tablet —');
await shot({ category: 'desktop', name: 'home-1440x900', params: { screen: 'home', theme: 'dark' }, vp: '1440x900', role: 'desktop' });
await shot({ category: 'desktop', name: 'home-768x1024-light', params: { screen: 'home', theme: 'light' }, vp: '768x1024', role: 'desktop' });
await shot({ category: 'desktop', name: 'progress-1440x900', params: { screen: 'progress', theme: 'dark' }, vp: '1440x900', role: 'desktop' });
await shot({ category: 'desktop', name: 'plans-1440x900', params: { screen: 'plans', theme: 'dark' }, vp: '1440x900', role: 'desktop' });
await shot({ category: 'desktop', name: 'program-editor-1440x900', params: { screen: 'program-editor', theme: 'dark' }, vp: '1440x900', role: 'desktop' });
await shot({ category: 'desktop', name: 'appearance-1440x900', params: { screen: 'appearance', theme: 'dark' }, vp: '1440x900', role: 'desktop' });
await shot({ category: 'desktop', name: 'seasons-1440x900', params: { screen: 'seasons', theme: 'dark' }, vp: '1440x900', role: 'desktop' });
await shot({ category: 'desktop', name: 'icons-1440x900', params: { screen: 'icons', theme: 'dark' }, vp: '1440x900', role: 'desktop' });
await shot({ category: 'desktop', name: 'home-1440x900-amoled', params: { screen: 'home', theme: 'black' }, vp: '1440x900', role: 'desktop' });

// ── 9. Curated contact sheets (composed locally in browser) ─────────────────
const sheetPage = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
sheetPage.setDefaultTimeout(15000);
async function buildSheet({ name, title, subtitle, columns, width, items }) {
  const css = `*{box-sizing:border-box}body{margin:0;background:#f4f1ea;color:#17211e;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;padding:22px}h1{font-size:22px;margin:0 0 4px;letter-spacing:-.02em}p.sub{margin:0 0 16px;color:#52645e;font-size:12px}.grid{display:grid;grid-template-columns:repeat(${columns},minmax(0,1fr));gap:14px}.card{background:#fff;border-radius:12px;padding:8px;box-shadow:0 1px 4px rgba(16,33,28,.12)}.cap{font-size:11px;font-weight:650;margin:0 0 6px;color:#263832;display:flex;justify-content:space-between;gap:8px}.cap span{font-weight:500;color:#65756f}img{display:block;width:100%;height:auto;border-radius:8px;border:1px solid #dde4e0;background:#0e1211}.note{margin-top:14px;color:#65756f;font-size:11px}`;
  const cards = items.map((it) => `<figure style="margin:0" class="card"><figcaption class="cap">${it.label}<span>${it.sub || ''}</span></figcaption><img src="${it.src}" alt="${it.label}"></figure>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><h1>${title}</h1><p class="sub">${subtitle}</p><div class="grid">${cards}</div><p class="note">Synthetic prototype evidence · local assets only · Studio 3.0 Phase B.1 · ${GENERATED}</p></body></html>`;
  await sheetPage.setViewportSize({ width, height: 900 });
  await sheetPage.setContent(html, { waitUntil: 'load' });
  await sheetPage.waitForFunction(() => [...document.images].every((img) => img.complete && img.naturalWidth > 0), null, { timeout: 15000 });
  const out = path.join(SHEETS, `${name}.jpg`);
  await mkdir(path.dirname(out), { recursive: true });
  await sheetPage.screenshot({ path: out, fullPage: true, type: 'jpeg', quality: 84 });
  const info = await sheetPage.evaluate(() => ({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight }));
  sheets.push({ file: rel(out), title, items: items.length, width: info.width, height: info.height, generated: GENERATED });
  console.log(`  sheet ${name} (${items.length} items, ${info.width}x${info.height})`);
}
function shotFile(category, name) { return path.join(SHOTS, category, `${name}.png`); }
function refFile(relDocs) { return path.join(DOCS, relDocs); }

if (!skipSheets) {
  console.log('— Sheets —');
  // 3-way comparisons: 0.39.0 baseline → Phase B → Phase B.1 (390 and 412, dark and light)
  for (const vp of ['390x844', '412x915']) {
    for (const screen of ['home', 'active', 'progress', 'plans']) {
      const items = [];
      for (const theme of ['dark', 'light']) {
        for (const [era, src] of [
          ['0.39.0 baseline', refFile(`screenshots/baseline/${theme}/${screen}-${vp}.png`)],
          ['Phase B (B+ Teal)', refFile(`phase-b/screenshots/teal/${theme}/${screen}-${vp}.png`)],
          ['Phase B.1 (current)', shotFile(`core/${theme}`, `${screen}-${vp}`)],
        ]) {
          if (await exists(src)) items.push({ label: `${screen} · ${theme}`, sub: era, src: refUrl(src) });
        }
      }
      await buildSheet({ name: `compare-${screen}-${vp}`, title: `0.39.0 → Phase B → Phase B.1 · ${screen}`, subtitle: `${vp} viewport · top row dark, bottom row light · preserved baseline and Phase B evidence unchanged`, columns: 3, width: 1220, items });
    }
  }
  const extendedList = ['history', 'train', 'active', 'progress', 'plans', 'finish', 'recovery', 'settings', 'program-editor', 'appearance', 'home-customise', 'icons', 'seasons', 'library', 'exercise-detail', 'share', 'run-live', 'checkin', 'profile', 'connected', 'backup', 'onboarding', 'components', 'strength-detail', 'running-detail', 'recovery-metric', 'history'];
  const overviewItems = [];
  const labelMap = { 'home': 'Home', 'train': 'Train', 'active': 'Active workout', 'progress': 'Progress', 'plans': 'Plans', 'history': 'History', 'strength-detail': 'Strength detail', 'running-detail': 'Running detail', 'library': 'Exercise Library', 'exercise-detail': 'Exercise detail', 'finish': 'Finish & review', 'run-live': 'Live GPS run', 'share': 'Share Studio', 'program-editor': 'Program editor', 'recovery': 'Recovery', 'recovery-metric': 'Recovery metric', 'checkin': 'Daily check-in', 'settings': 'Settings', 'profile': 'Profile editor', 'connected': 'Connected apps', 'backup': 'Backup & restore', 'onboarding': 'Onboarding', 'components': 'Component kit', 'appearance': 'Appearance & Personalisation (new)', 'home-customise': 'Customise Home (new)', 'icons': 'App icon selection (new)', 'seasons': 'Seasonal themes (new)' };
  const uniqueScreens = [...new Set(extendedList)];
  // All 27 prototype screens, dark 390: core hires files + extended files
  for (const screen of ['home', 'train', 'active', 'progress', 'plans']) overviewItems.push({ label: labelMap[screen], sub: 'core · 390 dark 2x', src: refUrl(shotFile('core/dark', `${screen}-390x844`)) });
  for (const screen of EXT) overviewItems.push({ label: labelMap[screen] || screen, sub: screen === 'appearance' || screen === 'home-customise' || screen === 'icons' || screen === 'seasons' ? 'new · 390 dark' : 'extended · 390 dark', src: refUrl(shotFile('extended/dark', `${screen}-390x844`)) });
  await buildSheet({ name: 'b1-27-screens', title: 'Studio 3.0 Phase B.1 · 27 prototype screens', subtitle: '5 core + 22 extended (four new personalisation screens) · 390×844 dark · synthetic data', columns: 5, width: 1420, items: overviewItems });

  await buildSheet({ name: 'colour-gallery', title: 'Accent gallery · 12 named accents', subtitle: 'Home at 390×844 dark · accent derives semantic tokens; original choice is preserved separately', columns: 4, width: 1200, items: ACCENTS.map((a) => ({ label: a[0].toUpperCase() + a.slice(1), sub: 'named accent', src: refUrl(shotFile('colours/accents', `${a}-home-390x844`)) })) });
  await buildSheet({ name: 'custom-extremes', title: 'Extreme custom colours · light / dark / AMOLED', subtitle: 'Valid HEX values are preserved as chosen colour; rendered tokens are derived for contrast. 8 extremes × 3 appearances.', columns: 6, width: 1440, items: EXTREMES.flatMap((hex) => ['light', 'dark', 'black'].map((theme) => ({ label: `${hex} · ${theme}`, sub: 'custom', src: refUrl(shotFile('colours/custom', `${hex.slice(1)}-${theme}-appearance-390x844`)) }))) });
  await buildSheet({ name: 'icon-gallery', title: 'OpenHybrid app icon collection · 9 original icons', subtitle: 'Adaptive layers rendered in a squircle preview mask · launcher masks are previewed in-app · device-local selection', columns: 3, width: 1120, items: ICONS.map((id) => ({ label: id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' '), sub: 'original icon', src: refUrl(shotFile('icons', `${id}-icons-390x844`)) })) });
  await buildSheet({ name: 'seasonal-gallery', title: 'Seasonal themes · before / after', subtitle: 'Off default → optional seasonal accent and restrained decoration; base accent preserved; hidden during active workouts by default', columns: 4, width: 1220, items: [
    { label: 'Normal (before)', sub: 'season off', src: refUrl(shotFile('seasons', 'seasons-normal-before-390x844')) },
    ...['christmas', 'halloween', 'newyear', 'easter', 'birthday'].map((s) => ({ label: s === 'newyear' ? 'New Year' : s[0].toUpperCase() + s.slice(1), sub: 'after · dark', src: refUrl(shotFile('seasons', `${s}-home-dark-390x844`)) })),
    { label: 'Christmas · light', sub: 'after · light', src: refUrl(shotFile('seasons', 'christmas-home-light-390x844')) },
    { label: 'Christmas · festive', sub: 'intensity festive', src: refUrl(shotFile('seasons', 'christmas-home-dark-festive-390x844')) },
    { label: 'Christmas · no accent override', sub: 'chosen accent kept', src: refUrl(shotFile('seasons', 'christmas-home-dark-no-accent-override-390x844')) },
  ] });
  await buildSheet({ name: 'logger-gallery', title: 'Active logger · 320px, keyboard and scenarios', subtitle: 'Primary Log set stays visible at 320×568 and with simulated keyboard at 390×500; unilateral sides independent; drop/AMRAP/timed/RPE variants', columns: 4, width: 1280, items: [
    { label: '320×568', sub: 'short phone', src: refUrl(shotFile('active', 'active-320x568')) },
    { label: '390×500 keyboard', sub: 'simulated keyboard', src: refUrl(shotFile('active', 'active-keyboard-390x500')) },
    ...['long12', 'drop', 'amrap', 'unilateral', 'timed', 'rpe'].map((s) => ({ label: s, sub: 'scenario', src: refUrl(shotFile('active', `active-${s}-390x844`)) })),
  ] });
  await buildSheet({ name: 'home-states', title: 'Home · athlete states', subtitle: 'Compact readiness, active-session priority, honest empty/no-wearable/completed/incomplete states', columns: 5, width: 1400, items: ['empty', 'rest', 'deload', 'missed', 'returning', 'active', 'low', 'nowearable', 'completed', 'incomplete'].map((s) => ({ label: s, sub: '390 dark', src: refUrl(shotFile('states', `home-${s}-390x844`)) })) });
  await buildSheet({ name: 'desktop-tablet', title: 'Desktop and tablet refinement', subtitle: 'Approved desktop direction preserved; selective 2-column dashboard on larger screens; tablet stacks cleanly where needed', columns: 4, width: 1380, items: [
    { label: 'Home 1440', sub: 'desktop dark', src: refUrl(shotFile('desktop', 'home-1440x900')) },
    { label: 'Home 768', sub: 'tablet light', src: refUrl(shotFile('desktop', 'home-768x1024-light')) },
    { label: 'Progress 1440', sub: 'desktop dark', src: refUrl(shotFile('desktop', 'progress-1440x900')) },
    { label: 'Plans 1440', sub: 'desktop dark', src: refUrl(shotFile('desktop', 'plans-1440x900')) },
    { label: 'Program editor 1440', sub: 'desktop dark', src: refUrl(shotFile('desktop', 'program-editor-1440x900')) },
    { label: 'Appearance 1440', sub: 'desktop dark', src: refUrl(shotFile('desktop', 'appearance-1440x900')) },
    { label: 'Seasons 1440', sub: 'desktop dark', src: refUrl(shotFile('desktop', 'seasons-1440x900')) },
    { label: 'Home AMOLED 1440', sub: 'desktop black', src: refUrl(shotFile('desktop', 'home-1440x900-amoled')) },
  ] });
}

// ── 10. Manifest + size report ──────────────────────────────────────────────
let bytes = 0;
for (const entry of [...shots, ...sheets]) {
  try { bytes += (await stat(path.join(PB1, entry.file))).size; } catch {}
}
const categories = shots.reduce((acc, s) => { acc[s.category] = (acc[s.category] || 0) + 1; return acc; }, {});
const manifest = {
  phase: 'Studio 3.0 Phase B.1', generated: GENERATED,
  note: 'Curated evidence only. Preserved baseline and Phase B evidence is read for comparison sheets and never modified.',
  counts: { screenshots: shots.length, sheets: sheets.length, categories }, referencedEvidence: { baseline: 'docs/design/studio-3.0/screenshots/baseline', phaseB: 'docs/design/studio-3.0/phase-b' },
  newScreens: ['appearance', 'home-customise', 'icons', 'seasons'], privacy: 'synthetic fixture data and local assets only',
  totalBytes: bytes, shots, sheets,
};
await writeFile(path.join(EVIDENCE, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`\nCaptured ${shots.length} screenshots + ${sheets.length} sheets = ${(bytes / 1024 / 1024).toFixed(2)} MB.`);
if (failures.length) {
  console.error(`\n${failures.length} capture problems:`);
  for (const f of failures) console.error('  • ' + f);
  process.exitCode = 1;
}
await browser.close();
server.close();
