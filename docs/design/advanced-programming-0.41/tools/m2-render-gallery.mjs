// Real-Chromium gallery renderer for the isolated M2 Advanced Set Programming harness.
// Synthetic data only; local 127.0.0.1 server; external network blocked.
// Run: node docs/design/advanced-programming-0.41/tools/m2-render-gallery.mjs
import { mkdirSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveChromium } from '../../../../scripts/browser-runtime.mjs';
import { startM2PreviewServer } from './m2-harness-server.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const galleryDir = resolve(root, 'm2/gallery');
mkdirSync(galleryDir, { recursive: true });
const server = await startM2PreviewServer(undefined, 0);

const SCREENS = [
  { id: 'examples', group: 'Entry & examples', title: 'Examples library — progressive disclosure through Set plan', params: 'screen=examples' },
  { id: 'builder-bench', group: 'Set plan authoring', title: 'Bench — top set 105×5 + three 90 kg back-offs', params: 'screen=builder&example=bench-top-backoff' },
  { id: 'builder-squat', group: 'Set plan authoring', title: 'Squat — 3×3–5 Double progression range', params: 'screen=builder&example=squat-double' },
  { id: 'builder-percentage', group: 'Set plan authoring', title: 'Percentage block — 87.5% TM top + back-offs', params: 'screen=builder&example=percentage-block' },
  { id: 'builder-drop', group: 'Set plan authoring', title: 'Dumbbell drop chain — 30→22.5→15 kg segments', params: 'screen=builder&example=dumbbell-drop-chain' },
  { id: 'builder-restpause', group: 'Set plan authoring', title: 'Rest-pause lateral raises — mini-set segments', params: 'screen=builder&example=lateral-rest-pause' },
  { id: 'builder-pullup', group: 'Set plan authoring', title: 'Bodyweight + assisted pull-ups', params: 'screen=builder&example=pullup-modes' },
  { id: 'builder-unilateral', group: 'Set plan authoring', title: 'Unilateral split squats — each side', params: 'screen=builder&example=unilateral-lunge' },
  { id: 'builder-timed-carry', group: 'Set plan authoring', title: 'Timed hold + loaded carry shapes', params: 'screen=builder&example=timed-carry' },
  { id: 'builder-repeated', group: 'Set plan authoring', title: 'Repeated Bench Press blocks — ordered identities', params: 'screen=builder&example=repeated-bench' },
  { id: 'builder-skill-targets', group: 'Set plan authoring', title: 'Warm-ups, AMRAP and failure targets', params: 'screen=builder&example=skill-targets' },
  { id: 'builder-structure-lab', group: 'Set plan authoring', title: 'Myo-reps + cluster supported structures', params: 'screen=builder&example=structure-lab' },
  { id: 'builder-detail', group: 'Set plan authoring', title: 'Set detail — per-set target, load, rest, effort, tempo', params: 'screen=builder&example=bench-top-backoff&details=1' },
  { id: 'builder-segment-detail', group: 'Set plan authoring', title: 'Structured segment editor — drop chain', params: 'screen=builder&example=dumbbell-drop-chain&details=1' },
  { id: 'builder-validation', group: 'Validation & states', title: 'Validation state — invalid tempo blocks Save', params: 'screen=builder&example=bench-top-backoff&demo=validation' },
  { id: 'builder-empty', group: 'Validation & states', title: 'Empty set plan — no sets yet, Save disabled', params: 'screen=builder&example=empty' },
  { id: 'preview-bench', group: 'Read-only workout preview', title: 'Preview — bench top/back-off resolved loads', params: 'screen=preview&example=bench-top-backoff' },
  { id: 'preview-percentage', group: 'Read-only workout preview', title: 'Preview — percentage TM 105/90 kg', params: 'screen=preview&example=percentage-block' },
  { id: 'preview-drop', group: 'Read-only workout preview', title: 'Preview — drop segments once in one parent set', params: 'screen=preview&example=dumbbell-drop-chain' },
  { id: 'preview-restpause', group: 'Read-only workout preview', title: 'Preview — rest-pause mini-sets', params: 'screen=preview&example=lateral-rest-pause' },
  { id: 'preview-pullup', group: 'Read-only workout preview', title: 'Preview — bodyweight and assisted modes', params: 'screen=preview&example=pullup-modes' },
  { id: 'preview-unilateral', group: 'Read-only workout preview', title: 'Preview — unilateral each-side note', params: 'screen=preview&example=unilateral-lunge' },
  { id: 'preview-timed-carry', group: 'Read-only workout preview', title: 'Preview — 45 s hold and 40 m carry', params: 'screen=preview&example=timed-carry' },
  { id: 'preview-repeated', group: 'Read-only workout preview', title: 'Preview — repeated blocks labelled Block 1 / Block 2', params: 'screen=preview&example=repeated-bench' },
  { id: 'preview-skill-targets', group: 'Read-only workout preview', title: 'Preview — warm-ups, AMRAP and failure rows', params: 'screen=preview&example=skill-targets' },
  { id: 'preview-structure-lab', group: 'Read-only workout preview', title: 'Preview — myo-rep and cluster segments', params: 'screen=preview&example=structure-lab' },
  { id: 'json-export', group: 'Plan JSON & validation', title: 'v3 export — TM requirement without personal TM values', params: 'screen=json&example=percentage-block' },
  { id: 'json-import-valid', group: 'Plan JSON & validation', title: 'Legacy import preview — straight-set normalization + adjustments', params: 'screen=json&example=bench-top-backoff&import=legacy&validateImport=1' },
  { id: 'json-import-dirty', group: 'Plan JSON & validation', title: 'Dirty v3 import — unknown fields reported, sanitized', params: 'screen=json&example=bench-top-backoff&import=dirty&validateImport=1' },
  { id: 'json-import-invalid', group: 'Plan JSON & validation', title: 'Invalid JSON — confirmation disabled', params: 'screen=json&example=bench-top-backoff&import=invalid&validateImport=1' },
];
const screenById = new Map(SCREENS.map((screen) => [screen.id, screen]));
const ALL_VIEWPORTS = [
  [320, 568], [360, 800], [390, 844], [412, 844], [430, 932], [768, 1024],
  [820, 1180], [1024, 768], [1280, 800], [1440, 900], [1920, 1080], [844, 390],
];
const VIEWPORT_ORDER = ['320×568', '360×800', '390×844', '412×844', '430×932', '768×1024', '820×1180', '1024×768', '1280×800', '1440×900', '1920×1080', '844×390'];
const captures = [];
const add = (screenId, width, height, options = {}) => {
  captures.push({
    screen: screenId, width, height,
    theme: options.theme || 'dark', accent: options.accent || 'teal',
    customHex: options.customHex || '', surface: options.surface || 'neutral',
    scale: options.scale || 100, reduced: options.reduced || false,
    label: options.label || null,
  });
};

for (const screen of SCREENS.map((item) => item.id)) {
  add(screen, 390, 844, { theme: 'light' });
  add(screen, 390, 844, { theme: 'dark' });
}
const keyScreens = [
  'builder-bench', 'builder-drop', 'builder-detail', 'builder-validation', 'builder-empty',
  'preview-bench', 'preview-drop', 'json-import-valid',
];
for (const screen of keyScreens) {
  add(screen, 390, 844, { theme: 'light', scale: 200 });
  add(screen, 390, 844, { theme: 'dark', scale: 200 });
}
const amoledScreens = [
  'examples', 'builder-bench', 'builder-drop', 'builder-detail', 'builder-validation',
  'preview-bench', 'preview-drop', 'json-import-valid',
];
for (const screen of amoledScreens) {
  add(screen, 412, 844, { theme: 'dark' });
  add(screen, 412, 844, { theme: 'amoled', label: 'AMOLED' });
}
for (const screen of ['builder-bench', 'builder-drop', 'builder-validation', 'preview-bench', 'json-import-valid']) {
  for (const [width, height] of ALL_VIEWPORTS) {
    if (width === 390 && height === 844) continue;
    add(screen, width, height, { theme: 'dark', label: width === 844 ? 'Phone landscape' : null });
  }
}
add('builder-bench', 390, 844, { theme: 'light', accent: 'custom', customHex: '#d946ef', surface: 'tinted', label: 'Light · custom accent · tinted' });
add('builder-bench', 390, 844, { theme: 'dark', accent: 'custom', customHex: '#d946ef', surface: 'tinted', label: 'Studio · custom accent · tinted' });
add('builder-drop', 390, 844, { theme: 'dark', accent: 'violet', surface: 'tinted', label: 'Studio · Violet tinted' });
add('preview-bench', 390, 844, { theme: 'light', accent: 'amber', surface: 'tinted', label: 'Light · Amber tinted' });
add('builder-detail', 390, 844, { theme: 'dark', reduced: true, accent: 'teal', label: 'Reduced motion' });

const slug = (c) => {
  const theme = c.theme === 'amoled' ? 'amoled' : c.theme;
  const accent = c.accent === 'custom' ? `custom${c.customHex.replace('#', '')}` : c.accent;
  return `${c.screen}__${c.width}x${c.height}__${theme}__text${c.scale}__${accent}${c.surface === 'tinted' ? '__tinted' : ''}${c.reduced ? '__reduced' : ''}`;
};

for (const file of readdirSync(galleryDir)) {
  if (file.endsWith('.png')) rmSync(resolve(galleryDir, file));
}

const { chromium, executablePath } = await resolveChromium({ required: true });
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
const externalRequests = [];
await context.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (url.hostname === '127.0.0.1' && url.port === String(server.port)) await route.continue();
  else { externalRequests.push(url.href); await route.abort('blockedbyclient'); }
});
const page = await context.newPage();
const consoleErrors = [];
page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(`console: ${msg.text()}`); });

function buildUrl(screenId, c, chrome = false) {
  const screen = screenById.get(screenId);
  const query = new URLSearchParams(`${screen.params}&theme=${c.theme || 'dark'}&scale=${c.scale || 100}&accent=${c.accent || 'teal'}&surface=${c.surface || 'neutral'}${c.customHex ? `&customHex=${encodeURIComponent(c.customHex)}` : ''}${c.reduced ? '&reduced=1' : ''}${chrome ? '' : '&chrome=0'}`);
  return `${server.harnessUrl}?${query.toString()}`;
}

const geometryOf = () => page.evaluate(() => {
  const doc = document.documentElement;
  const overflow = Math.max(doc.scrollWidth, document.body.scrollWidth) - doc.clientWidth;
  const controls = [...document.querySelectorAll('button, input, select, textarea, summary')].filter((el) => {
    const r = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  });
  const clipped = [];
  const undersized = [];
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    if (r.right > doc.clientWidth + 1 || r.left < -1) clipped.push({ tag: el.tagName, label: el.getAttribute('aria-label') || el.textContent.trim().slice(0, 24) });
    if (r.height < 43.5 || (el.tagName !== 'TEXTAREA' && el.type !== 'color' && r.width < 43.5)) {
      undersized.push({ tag: el.tagName, label: el.getAttribute('aria-label') || el.textContent.trim().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height) });
    }
  }
  return { width: doc.clientWidth, scrollWidth: doc.scrollWidth, scrollHeight: doc.scrollHeight, overflow, clippedCount: clipped.length, clipped: clipped.slice(0, 4), undersizedCount: undersized.length, undersized: undersized.slice(0, 4) };
});

const failures = [];
const entries = [];
const seenCaptureFiles = new Set();
const uniqueCaptures = captures.filter((capture) => {
  const file = `${slug(capture)}.png`;
  if (seenCaptureFiles.has(file)) return false;
  seenCaptureFiles.add(file);
  return true;
});
for (const c of uniqueCaptures) {
  await page.setViewportSize({ width: c.width, height: c.height });
  await page.emulateMedia({ colorScheme: c.theme === 'light' ? 'light' : 'dark' });
  const url = buildUrl(c.screen, c);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('#app h1', { timeout: 15000 });
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(40);
  const geometry = await geometryOf();
  const file = `${slug(c)}.png`;
  if (geometry.overflow > 2) failures.push({ file, kind: 'horizontal-overflow', geometry });
  if (geometry.clippedCount > 0) failures.push({ file, kind: 'clipped-control', geometry });
  if (geometry.undersizedCount > 0) failures.push({ file, kind: 'undersized-control', geometry });
  await page.screenshot({ path: resolve(galleryDir, file), fullPage: true });
  const screen = screenById.get(c.screen);
  entries.push({
    file, screen: c.screen, title: screen.title, group: screen.group,
    params: screen.params, viewport: `${c.width}×${c.height}`, width: c.width, height: c.height,
    theme: c.label || (c.theme === 'light' ? 'Light' : c.theme === 'amoled' ? 'AMOLED' : 'Studio dark'),
    accent: c.accent === 'custom' ? `Custom ${c.customHex}` : c.accent,
    surface: c.surface, textScale: `${c.scale}%`, reducedMotion: c.reduced,
    renderedSize: `${geometry.width}×${geometry.scrollHeight}`,
    overflowPx: geometry.overflow, clippedControls: geometry.clippedCount, undersizedControls: geometry.undersizedCount,
    synthetic: true, kind: 'M2 isolated harness Chromium screenshot',
  });
}

// Complete responsive geometry audit: every screen × every required viewport in Studio dark,
// plus every screen at 320px @200% Light/Dark and every screen at 390px @200% Light/Dark.
const auditTargets = [];
for (const screen of SCREENS) {
  for (const [width, height] of ALL_VIEWPORTS) {
    auditTargets.push({ screen: screen.id, width, height, theme: 'dark', scale: 100, audit: 'all-screens-all-viewports' });
  }
  for (const theme of ['light', 'dark']) {
    auditTargets.push({ screen: screen.id, width: 320, height: 568, theme, scale: 200, audit: 'narrow-200pct' });
    auditTargets.push({ screen: screen.id, width: 390, height: 844, theme, scale: 200, audit: 'mobile-200pct' });
  }
  auditTargets.push({ screen: screen.id, width: 412, height: 844, theme: 'amoled', scale: 100, audit: 'amoled' });
  auditTargets.push({ screen: screen.id, width: 390, height: 844, theme: 'light', accent: 'custom', customHex: '#d946ef', surface: 'tinted', scale: 100, audit: 'custom-accent-tinted' });
}
const layoutAudit = [];
for (const target of auditTargets) {
  await page.setViewportSize({ width: target.width, height: target.height });
  await page.goto(buildUrl(target.screen, target), { waitUntil: 'load' });
  await page.waitForSelector('#app h1', { timeout: 15000 });
  const geometry = await geometryOf();
  const record = {
    screen: target.screen, width: target.width, height: target.height, theme: target.theme,
    scale: target.scale, accent: target.accent || 'teal', surface: target.surface || 'neutral',
    audit: target.audit, overflowPx: geometry.overflow,
    clippedControls: geometry.clippedCount, undersizedControls: geometry.undersizedCount,
  };
  layoutAudit.push(record);
  if (geometry.overflow > 2 || geometry.clippedCount > 0 || geometry.undersizedCount > 0) {
    failures.push({ file: `layout-audit-${target.screen}-${target.width}x${target.height}-${target.theme}-${target.scale}`, kind: target.audit, geometry });
  }
}

await browser.close();
await server.close();

const groupOrder = ['Entry & examples', 'Set plan authoring', 'Validation & states', 'Read-only workout preview', 'Plan JSON & validation'];
entries.sort((a, b) =>
  groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group)
  || SCREENS.findIndex((s) => s.id === a.screen) - SCREENS.findIndex((s) => s.id === b.screen)
  || a.width - b.width || a.height - b.height
  || a.theme.localeCompare(b.theme) || a.textScale.localeCompare(b.textScale));

const summary = {
  generatedBy: 'docs/design/advanced-programming-0.41/tools/m2-render-gallery.mjs',
  syntheticOnly: true,
  harness: 'docs/design/advanced-programming-0.41/m2/harness/index.html',
  captureCount: entries.length,
  screenCount: SCREENS.length,
  groups: groupOrder,
  themes: ['Light', 'Studio dark', 'AMOLED', 'Custom accent #d946ef', 'Violet tinted', 'Amber tinted'],
  accents: ['teal', 'custom #d946ef', 'violet', 'amber'],
  surfaces: ['neutral', 'tinted'],
  viewports: VIEWPORT_ORDER,
  textScales: ['100%', '200%'],
  reducedMotionCapture: entries.some((entry) => entry.reducedMotion),
  geometryFailures: failures,
  geometryFailureCount: failures.length,
  auditTargets: layoutAudit.length,
  auditFailureCount: layoutAudit.filter((item) => item.overflowPx > 2 || item.clippedControls > 0 || item.undersizedControls > 0).length,
  externalRequests: externalRequests.length,
  consoleOrPageErrors: consoleErrors.length,
  layoutAudit,
  entries,
};
writeFileSync(resolve(galleryDir, 'manifest.json'), `${JSON.stringify(summary, null, 2)}\n`);

function cardHTML(entry) {
  return `<a class="card" href="./${entry.file}" aria-label="${entry.title} — ${entry.viewport} ${entry.theme} ${entry.textScale}">
    <span class="thumb"><img src="./${entry.file}" alt="${entry.title} at ${entry.viewport}, ${entry.theme}, text ${entry.textScale}" loading="lazy"></span>
    <span class="meta"><strong>${entry.title}</strong><small>${entry.viewport} · ${entry.theme} · ${entry.accent} · Text ${entry.textScale} · ${entry.renderedSize}px</small></span>
  </a>`;
}

const galleryHTML = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>openHybrid 0.41 M2 Advanced Set Programming gallery (synthetic)</title>
<style>
:root{color-scheme:light dark;--bg:#F8F7F3;--surface:#fff;--ink:#222523;--muted:#5F655E;--line:rgba(34,37,35,.14);--accent:#087465}
@media(prefers-color-scheme:dark){:root{--bg:#151614;--surface:#20231F;--ink:#F3F2ED;--muted:#ACB0A8;--line:rgba(255,255,255,.1);--accent:#9FE4CF}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
header,main{max-width:1500px;margin:0 auto;padding:24px}header{padding-bottom:8px}h1{font-size:1.8rem;letter-spacing:-.03em;margin:0 0 .3rem}p{color:var(--muted);max-width:95ch;margin:.2rem 0}
.banner{border-left:3px solid var(--accent);padding:.6rem .8rem;background:color-mix(in srgb,var(--accent) 10%,transparent);border-radius:0 8px 8px 0;margin:1rem 0;color:var(--ink)}
nav.toc{display:flex;flex-wrap:wrap;gap:.5rem;margin:1rem 0}nav.toc a{padding:.4rem .7rem;border:1px solid var(--line);border-radius:999px;color:var(--ink);text-decoration:none;font-size:.82rem}
h2{margin:2rem 0 .8rem;font-size:1.25rem}.group{margin:1.8rem 0}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px}
.card{display:flex;flex-direction:column;text-decoration:none;color:inherit;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--surface);min-width:0}
.thumb{display:block;background:#8882;aspect-ratio:4/5;overflow:hidden}.thumb img{width:100%;height:100%;object-fit:contain;display:block}
.meta{padding:10px 12px;display:flex;flex-direction:column;gap:3px}.meta strong{font-size:.86rem}.meta small{color:var(--muted);font-size:.72rem}
footer{margin:2rem 0;color:var(--muted);font-size:.8rem}
</style></head><body>
<header>
  <p style="text-transform:uppercase;letter-spacing:.08em;font-size:.72rem;color:var(--muted)">openHybrid 0.41.0 · M2 Advanced Set Programming</p>
  <h1>Advanced Set Programming — isolated harness gallery</h1>
  <p>${entries.length} real-Chromium captures across ${SCREENS.length} screens and ${VIEWPORT_ORDER.length} viewports. Harness: <a href="../harness/index.html">m2/harness/index.html</a>. All data synthetic; no production UI, storage or progression engine was connected.</p>
  <div class="banner"><strong>Synthetic isolated evidence.</strong> ${layoutAudit.length} layout audits completed · ${failures.length} geometry/controls failures · ${externalRequests.length} external requests · ${consoleErrors.length} console/page errors. Studio 3.0 tokens via the shared appearance model, including Light, Studio dark, AMOLED, custom accent, tinted surfaces, 200% text and reduced motion.</div>
  <nav class="toc" aria-label="Sections">${groupOrder.map((group) => `<a href="#group-${group.replace(/[^a-z]+/gi, '-').toLowerCase()}">${group}</a>`).join('')} <a href="#all">All captures / manifest</a></nav>
</header>
<main>
${groupOrder.map((group) => `<section class="group" id="group-${group.replace(/[^a-z]+/gi, '-').toLowerCase()}"><h2>${group}</h2><div class="grid">${entries.filter((entry) => entry.group === group).map(cardHTML).join('')}</div></section>`).join('')}
<section class="group" id="all"><h2>All captures · manifest</h2><p>Machine-readable index: <a href="./manifest.json">manifest.json</a>. ${layoutAudit.length} audit rows are included with overflow, clipped-control and 44px target outcomes. Screens: ${SCREENS.map((screen) => screen.id).join(', ')}.</p></section>
<footer>Generated by docs/design/advanced-programming-0.41/tools/m2-render-gallery.mjs · M2 isolated harness only · synthetic data · no shipped assets.</footer>
</main></body></html>`;
writeFileSync(resolve(galleryDir, 'index.html'), galleryHTML);

console.log(JSON.stringify({
  captured: entries.length,
  screens: SCREENS.length,
  auditTargets: layoutAudit.length,
  geometryFailures: failures.length,
  externalRequests: externalRequests.length,
  consoleOrPageErrors: consoleErrors.length,
}, null, 2));
if (failures.length || externalRequests.length || consoleErrors.length) process.exitCode = 2;
