import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { buildCompactLinkedWorkoutFixture } from './lib/connected-athlete-hr-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\//, '') || 'index.html';
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`)) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
const { chromium, executablePath } = await resolveChromium({ required: true });
const browser = await chromium.launch({ headless: true, executablePath });
const f = buildCompactLinkedWorkoutFixture();
const audit = [];
const failures = [];
for (const theme of ['dark', 'light']) {
  for (const width of [320, 360, 390, 412, 430]) {
    for (const zoom of [false, true]) {
      const context = await createBrowserContext(browser, { viewport: { width, height: 915 }, timezoneId: 'Australia/Sydney', colorScheme: theme });
          const seededState = JSON.parse(JSON.stringify(f.state));
          if (theme === 'light') { seededState.settings.theme = 'light'; seededState.settings.palette = 'day'; }
          await context.addInitScript(([key, value]) => localStorage.setItem(key, value), ['hybrid_engine_v2_state', JSON.stringify(seededState)]);
          await context.addInitScript(pinClock, f.startTs);
          const page = await context.newPage();
          await page.goto(BASE, { waitUntil: 'networkidle' });
          await page.waitForFunction(() => typeof window._hybridGetProgram === 'function' && !!document.querySelector('#homeTodayCard #homePrimaryCta'));
          await page.evaluate(async ({ id, samples, sets }) => {
      const db = await import('/js/db.js');
      return db.saveActivityStream({ id, recordingId: id, samples, sets });
    }, { id: f.recording.id, samples: f.stream.samples, sets: f.stream.sets });
          await page.locator('#view-home [data-action="open-activities"]:visible').first().click();
          await page.waitForSelector('.activity-history-row');
          await page.locator('.activity-history-row', { hasText: 'Strength B' }).first().click();
          await page.waitForSelector('.actd-shell .ichart');
          if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
          await page.waitForTimeout(250);
    const metrics = await page.evaluate(() => {
      const section = document.querySelector('.actd-completed-strength');
      const table = document.querySelector('.actd-set-table');
      const tableRows = [...document.querySelectorAll('.actd-set-table tbody tr')];
      const cells = [...document.querySelectorAll('.actd-set-table tbody td')];
      return {
        theme: document.documentElement.dataset.theme || null,
        width: innerWidth,
        sectionHeight: section ? Math.round(section.getBoundingClientRect().height) : null,
        rowCount: tableRows.length,
        avgRowHeight: tableRows.length ? Math.round(tableRows.reduce((sum, row) => sum + row.getBoundingClientRect().height, 0) / tableRows.length) : null,
        overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
        layout: table ? (getComputedStyle(table).display === 'block' ? 'grid-alternative' : 'table') : 'missing',
        clippedCells: cells.filter((cell) => cell.scrollWidth > cell.clientWidth + 1 && getComputedStyle(cell).display !== 'block').length,
      };
    });
    audit.push({ width, zoom, ...metrics });
    const ok = metrics.rowCount === 11 && metrics.overflow <= 1 && metrics.clippedCells === 0
      && (!zoom || metrics.layout === 'grid-alternative')
      && (width !== 412 || zoom || metrics.layout === 'table');
    if (!ok) failures.push(audit[audit.length - 1]);
      await context.close();
    }
  }
}
await browser.close();
server.close();
console.log(JSON.stringify({ audit, failures }, null, 2));
if (failures.length) process.exit(1);
