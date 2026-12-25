// Real-Chromium renderer for the isolated 0.41 design prototype gallery.
// Synthetic data only. Requires the repo's Playwright Chromium install.
// Run: node docs/design/advanced-programming-0.41/tools/render-gallery.mjs
import { mkdirSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveChromium } from '../../../../scripts/browser-runtime.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const galleryDir = resolve(root, 'gallery');
mkdirSync(galleryDir, { recursive: true });
const prototypeUrl = pathToFileURL(resolve(root, 'prototypes/index.html')).href;

const screens = [
  { id: 'program', title: 'Program editor — Progression', group: 'Program builder' },
  { id: 'simple', title: 'Simple exercise target (beginner path)', group: 'Program builder' },
  { id: 'set-builder', title: 'Advanced set builder — top set + percentage back-offs', group: 'Program builder' },
  { id: 'progression-rule', title: 'Progression rule & live example', group: 'Program builder' },
  { id: 'training-max', title: 'Training max management', group: 'Program builder' },
  { id: 'weekly-preview', title: 'Weekly progression preview', group: 'Program builder' },
  { id: 'exercise-history', title: 'Exercise progression history', group: 'History & recommendations' },
  { id: 'workout', title: 'Active workout — 0 sets, no rest timer', group: 'Execution' },
  { id: 'workout-before', title: 'Workout — before starting', group: 'Execution' },
  { id: 'workout-top-rest', title: 'Workout — completed top set + running rest timer', group: 'Execution' },
  { id: 'workout-partial', title: 'Workout — partially completed back-offs', group: 'Execution' },
  { id: 'workout-completed', title: 'Workout — completed (4/4, 1,925 kg)', group: 'Execution' },
  { id: 'workout-failed', title: 'Workout — failed AMRAP target', group: 'Execution' },
  { id: 'workout-equipment', title: 'Workout — equipment constraint at 30 kg cap', group: 'Execution' },
  { id: 'workout-recovery', title: 'Workout — recovery hold', group: 'Execution' },
  { id: 'workout-override', title: 'Workout — manual override preserves suggestion', group: 'Execution' },
  { id: 'workout-repeated', title: 'Workout — repeated Bench Press blocks', group: 'Execution' },
  { id: 'explanation', title: 'Next-target explanation sheet', group: 'History & recommendations' },
  { id: 'override', title: 'Manual override sheet', group: 'History & recommendations' },
  { id: 'stall', title: 'Stall & plateau review', group: 'History & recommendations' },
  { id: 'deload', title: 'Deload recommendation & preview', group: 'Program builder' },
  { id: 'receipt', title: 'Post-workout progression summary (receipt)', group: 'Execution' },
];
const keyScreens = ['program', 'set-builder', 'workout', 'workout-top-rest', 'explanation', 'override', 'receipt'];
const shortKey = ['program', 'set-builder', 'workout', 'explanation'];

const captures = [];
const add = (screen, width, height, theme, amoled, scale) => {
  captures.push({ screen, width, height, theme, amoled, scale });
};
for (const screen of screens.map((s) => s.id)) {
  add(screen, 390, 844, 'light', false, 100);
  add(screen, 390, 844, 'dark', false, 100);
}
for (const screen of keyScreens) {
  add(screen, 412, 844, 'dark', false, 100);
  add(screen, 412, 844, 'dark', true, 100);
}
for (const screen of shortKey) {
  add(screen, 820, 1180, 'light', false, 100);
  add(screen, 820, 1180, 'dark', false, 100);
  add(screen, 1440, 900, 'light', false, 100);
  add(screen, 1440, 900, 'dark', false, 100);
}
for (const screen of ['program', 'set-builder', 'workout', 'explanation']) {
  add(screen, 390, 844, 'light', false, 200);
  add(screen, 390, 844, 'dark', false, 200);
}

const slug = (c) => {
  const theme = c.theme === 'light' ? 'light' : c.amoled ? 'amoled' : 'dark';
  return `${c.screen}__${c.width}x${c.height}__${theme}__text${c.scale}`;
};

// Remove only generated PNGs from a previous run.
for (const file of readdirSync(galleryDir)) {
  if (file.endsWith('.png')) rmSync(resolve(galleryDir, file));
}

const { chromium, executablePath } = await resolveChromium({ required: true });
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
const entries = [];
const failures = [];
for (const c of captures) {
  const context = await browser.newContext({
    viewport: { width: c.width, height: c.height },
    deviceScaleFactor: 1,
    colorScheme: c.theme === 'light' ? 'light' : 'dark',
  });
  await context.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (u.protocol === 'file:' || u.protocol === 'about:') await route.continue(); else await route.abort('blockedbyclient');
  });
  const page = await context.newPage();
  const url = `${prototypeUrl}?screen=${encodeURIComponent(c.screen)}&theme=${c.theme}${c.amoled ? '&amoled=1' : ''}&scale=${c.scale}&chrome=0`;
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(60);
  const geometry = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const overflow = Math.max(doc.scrollWidth, body.scrollWidth) - doc.clientWidth;
    const all = [...document.querySelectorAll('button, input, select, textarea, summary')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    const clipped = [];
    for (const el of all) {
      const r = el.getBoundingClientRect();
      if (r.right > doc.clientWidth + 1 || r.left < -1) {
        // Horizontal scrollers (tabs/rail) are allowed; verify the control sits in a scroll container.
        const scroller = el.closest('.tabs, .exercise-rail');
        if (!scroller) clipped.push({ tag: el.tagName, label: el.getAttribute('aria-label') || el.textContent.trim().slice(0, 30) });
      }
    }
    return { width: doc.clientWidth, scrollWidth: doc.scrollWidth, scrollHeight: doc.scrollHeight, overflow, clippedCount: clipped.length, clipped: clipped.slice(0, 4) };
  });
  if (geometry.overflow > 2) failures.push({ file: `${slug(c)}.png`, kind: 'horizontal-overflow', geometry });
  if (geometry.clippedCount > 0) failures.push({ file: `${slug(c)}.png`, kind: 'clipped-control', geometry });
  const file = `${slug(c)}.png`;
  await page.screenshot({ path: resolve(galleryDir, file), fullPage: true });
  const meta = screens.find((s) => s.id === c.screen);
  entries.push({
    file,
    screen: c.screen,
    title: meta.title,
    group: meta.group,
    viewport: `${c.width}×${c.height}`,
    width: c.width,
    height: c.height,
    theme: c.theme === 'light' ? 'Light' : c.amoled ? 'AMOLED' : 'Studio dark',
    textScale: `${c.scale}%`,
    renderedSize: `${geometry.width}×${geometry.scrollHeight}`,
    overflowPx: geometry.overflow,
    clippedControls: geometry.clippedCount,
    synthetic: true,
    kind: 'design prototype screenshot',
  });
  await page.close();
  await context.close();
}

// Narrow / large-text layout audit (no screenshots): all screens at 320px and 200% text.
const auditTargets = [];
for (const screen of screens.map((s) => s.id)) {
  for (const theme of ['light', 'dark']) {
    auditTargets.push({ screen, width: 320, height: 568, theme, scale: 200 });
  }
}
const layoutAudit = [];
for (const c of auditTargets) {
  const context = await browser.newContext({ viewport: { width: c.width, height: c.height }, colorScheme: c.theme === 'light' ? 'light' : 'dark' });
  const page = await context.newPage();
  const url = `${prototypeUrl}?screen=${encodeURIComponent(c.screen)}&theme=${c.theme}&scale=${c.scale}&chrome=0`;
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts?.ready);
  const g = await page.evaluate(() => {
    const doc = document.documentElement;
    const overflow = Math.max(doc.scrollWidth, document.body.scrollWidth) - doc.clientWidth;
    const clipped = [...document.querySelectorAll('button, input, select, textarea, summary')].filter((el) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      if (r.right > doc.clientWidth + 1 || r.left < -1) return !el.closest('.tabs, .exercise-rail');
      return false;
    }).length;
    return { overflow, clipped };
  });
  layoutAudit.push({ ...c, ...g });
  if (g.overflow > 2 || g.clipped > 0) failures.push({ file: `layout-audit-${c.screen}-${c.theme}`, kind: 'narrow-320-200pct', geometry: { ...c, ...g } });
  await context.close();
}

await browser.close();

// Grouped gallery order.
const groupOrder = ['Program builder', 'History & recommendations', 'Execution'];
const viewportOrder = ['390×844', '412×844', '820×1180', '1440×900'];
entries.sort((a, b) =>
  viewportOrder.indexOf(a.viewport) - viewportOrder.indexOf(b.viewport)
  || (a.width - b.width)
  || (a.theme.localeCompare(b.theme))
  || (a.textScale.localeCompare(b.textScale))
  || screens.findIndex((s) => s.id === a.screen) - screens.findIndex((s) => s.id === b.screen));

const manifest = {
  generatedBy: 'docs/design/advanced-programming-0.41/tools/render-gallery.mjs',
  baseline: 'public/main 0.40.0 (8bbcd2423df834efc8ce82a392d085e57501f261)',
  syntheticOnly: true,
  prototype: '../prototypes/index.html',
  captureCount: entries.length,
  themes: ['Light', 'Studio dark', 'AMOLED'],
  viewports: viewportOrder,
  textScales: ['100%', '200%'],
  geometryFailures: failures,
  narrowLayoutAudit: layoutAudit,
  entries,
};
writeFileSync(resolve(galleryDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

function cardHTML(e) {
  return `<a class="card" href="./${e.file}" aria-label="${e.title} — ${e.viewport} ${e.theme} ${e.textScale}">
    <span class="thumb"><img src="./${e.file}" alt="${e.title} at ${e.viewport}, ${e.theme}, text ${e.textScale}" loading="lazy"></span>
    <span class="meta"><strong>${e.title}</strong><small>${e.viewport} · ${e.theme} · Text ${e.textScale} · ${e.renderedSize}px</small></span>
  </a>`;
}

const galleryHTML = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>openHybrid 0.41 design prototype gallery (synthetic)</title>
<style>
:root{color-scheme:light dark;--bg:#F8F7F3;--surface:#fff;--ink:#222523;--muted:#5F655E;--line:rgba(34,37,35,.14);--accent:#087465}
@media(prefers-color-scheme:dark){:root{--bg:#151614;--surface:#20231F;--ink:#F3F2ED;--muted:#ACB0A8;--line:rgba(255,255,255,.1);--accent:#9FE4CF}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
header,main{max-width:1400px;margin:0 auto;padding:24px}header{padding-bottom:8px}h1{font-size:1.8rem;letter-spacing:-.03em;margin:0 0 .3rem}p{color:var(--muted);max-width:90ch;margin:.2rem 0}
.banner{border-left:3px solid var(--accent);padding:.6rem .8rem;background:color-mix(in srgb,var(--accent) 10%,transparent);border-radius:0 8px 8px 0;margin:1rem 0;color:var(--ink)}
nav.toc{display:flex;flex-wrap:wrap;gap:.5rem;margin:1rem 0}nav.toc a{padding:.4rem .7rem;border:1px solid var(--line);border-radius:999px;color:var(--ink);text-decoration:none;font-size:.82rem}
h2{margin:2rem 0 .8rem;font-size:1.25rem}.group{margin:1.8rem 0}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px}
.card{display:flex;flex-direction:column;text-decoration:none;color:inherit;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--surface);min-width:0}
.thumb{display:block;background:#8882;aspect-ratio:4/5;overflow:hidden}.thumb img{width:100%;height:100%;object-fit:contain;display:block}
.meta{padding:10px 12px;display:flex;flex-direction:column;gap:3px}.meta strong{font-size:.86rem}.meta small{color:var(--muted);font-size:.72rem}
footer{margin:2rem 0;color:var(--muted);font-size:.8rem}
</style></head><body>
<header>
  <p style="text-transform:uppercase;letter-spacing:.08em;font-size:.72rem;color:var(--muted)">openHybrid 0.41.0 · Phase 1 design evidence</p>
  <h1>Advanced Programming &amp; Progression — prototype gallery</h1>
  <p>${entries.length} real-Chromium captures of the isolated design prototype at <a href="../prototypes/index.html">prototypes/index.html</a>, including 10 coherent workout states. All data is synthetic and fictional. These are design artefacts, not shipped screens.</p>
  <div class="banner"><strong>Synthetic only.</strong> No production source, schema, version or cache files were changed. Prototype lives only under <code>docs/design/advanced-programming-0.41/</code>. All workout states derive volume, completion counts, rest timers, recommendations and previous values from one coherent fixture source.</div>
  <nav class="toc" aria-label="Sections">${groupOrder.map((g) => `<a href="#group-${g.replace(/[^a-z]+/gi, '-').toLowerCase()}">${g}</a>`).join('')} <a href="#all">All captures</a></nav>
</header>
<main>
${groupOrder.map((g) => `<section class="group" id="group-${g.replace(/[^a-z]+/gi, '-').toLowerCase()}"><h2>${g}</h2><div class="grid">${entries.filter((e) => e.group === g).map(cardHTML).join('')}</div></section>`).join('')}
<section class="group" id="all"><h2>All captures · manifest</h2><p>Machine-readable index: <a href="./manifest.json">manifest.json</a>. Geometry failures recorded: ${failures.length}.</p></section>
<footer>Generated by docs/design/advanced-programming-0.41/tools/render-gallery.mjs · baseline public/main 0.40.0 · design prototype only.</footer>
</main></body></html>`;
writeFileSync(resolve(galleryDir, 'index.html'), galleryHTML);

console.log(JSON.stringify({ captured: entries.length, geometryFailures: failures }, null, 2));
if (failures.length) process.exitCode = 2;
