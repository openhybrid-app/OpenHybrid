// @ts-check
// Render the Phase 4A coaching mockups to real Chromium screenshots.
// Usage: node docs/design/phase4-training-intelligence/mockups/render-mockups.mjs
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolveChromium } from '../../../../scripts/browser-runtime.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../screenshots');
await mkdir(OUT, { recursive: true });

const runtime = await resolveChromium();
if (!runtime) {
  console.error('Chromium is unavailable — install via npx playwright install chromium.');
  process.exit(1);
}
const { chromium, executablePath } = runtime;
const pageUrl = pathToFileURL(path.join(HERE, 'mockup.html')).href;

const captures = [
  { name: 'home-dark-390', screen: 'home', theme: 'dark', width: 390, height: 844 },
  { name: 'home-light-390', screen: 'home', theme: 'light', width: 390, height: 844 },
  { name: 'home-deload-dark-390', screen: 'home-deload', theme: 'dark', width: 390, height: 844 },
  { name: 'home-deload-light-390', screen: 'home-deload', theme: 'light', width: 390, height: 844 },
  { name: 'workout-dark-390', screen: 'workout', theme: 'dark', width: 390, height: 844 },
  { name: 'workout-light-390', screen: 'workout', theme: 'light', width: 390, height: 844 },
  { name: 'finish-dark-390', screen: 'finish', theme: 'dark', width: 390, height: 844 },
  { name: 'finish-light-390', screen: 'finish', theme: 'light', width: 390, height: 844 },
  { name: 'progress-dark-390', screen: 'progress', theme: 'dark', width: 390, height: 844 },
  { name: 'progress-light-390', screen: 'progress', theme: 'light', width: 390, height: 844 },
  { name: 'home-dark-320', screen: 'home', theme: 'dark', width: 320, height: 640 },
  { name: 'home-light-320', screen: 'home', theme: 'light', width: 320, height: 640 },
  { name: 'home-dark-390-200pct', screen: 'home', theme: 'dark', width: 390, height: 1200, text: '200' },
  { name: 'home-deload-dark-320-200pct', screen: 'home-deload', theme: 'dark', width: 320, height: 1200, text: '200' },
];

const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
const manifest = [];
for (const capture of captures) {
  const context = await browser.newContext({
    viewport: { width: capture.width, height: capture.height },
    deviceScaleFactor: 2,
    colorScheme: capture.theme,
  });
  const page = await context.newPage();
  const query = new URLSearchParams({ screen: capture.screen, theme: capture.theme });
  if (capture.text) query.set('text', capture.text);
  await page.goto(`${pageUrl}?${query.toString()}`, { waitUntil: 'load' });
  const audit = await page.evaluate(() => {
    const doc = document.documentElement;
    const smallTargets = [];
    for (const el of document.querySelectorAll('button, .btn, .link, .tab, .collapsible')) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      if (rect.height < 43.5 || rect.width < 43.5) {
        smallTargets.push({ text: (el.textContent || '').trim().slice(0, 40), w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    }
    return {
      viewportWidth: window.innerWidth,
      scrollWidth: doc.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      overflowX: doc.scrollWidth > window.innerWidth + 1,
      smallTargets,
      height: Math.max(doc.scrollHeight, document.body.scrollHeight),
    };
  });
  const file = path.join(OUT, `${capture.name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  manifest.push({ name: capture.name, file: `screenshots/${capture.name}.png`, ...capture, audit });
  await context.close();
}
await browser.close();
await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify({ capturedAt: new Date().toISOString(), captures: manifest }, null, 2));
let bad = 0;
for (const item of manifest) {
  const ok = !item.audit.overflowX && item.audit.smallTargets.length === 0;
  if (!ok) bad += 1;
  console.log(`${ok ? 'OK ' : 'WARN'} ${item.name}  ${item.width}px scrollWidth=${item.audit.scrollWidth} height=${item.audit.height}${item.audit.smallTargets.length ? ` small=${JSON.stringify(item.audit.smallTargets)}` : ''}`);
}
process.exitCode = bad ? 1 : 0;
