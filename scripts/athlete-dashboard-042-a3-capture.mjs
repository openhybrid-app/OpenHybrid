// =============================================================================
// OpenHybrid 0.42 Phase A.3 — visual evidence capture + before/reference/after
// comparison sheets
// -----------------------------------------------------------------------------
// Renders the isolated A.3 preview with synthetic data only and writes:
//   docs/design/athlete-dashboard-0.42/phase-a3/previews/  (PNGs + gallery)
//   docs/design/athlete-dashboard-0.42/phase-a3/sheets/    (comparison sheets)
//
// R0 reference archive is still missing and the live URL returns HTTP 401, so
// every reference cell is an explicit BLOCKED panel — no A.1 image is ever
// substituted as the A.3 reference. A.1 captures are used only as historical
// before context.
//
//   node scripts/athlete-dashboard-042-a3-capture.mjs
// =============================================================================
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-a3/previews');
const SHEET_DIR = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-a3/sheets');
const REL_OUT = 'docs/design/athlete-dashboard-0.42/phase-a3/previews';
const REL_SHEET = 'docs/design/athlete-dashboard-0.42/phase-a3/sheets';
const PREVIEW_PATH = 'prototype/athlete-dashboard-0.42-a2/';
const AREAS = ['overview', 'strength', 'load', 'conditioning', 'running', 'recovery', 'body', 'motorsport', 'consistency'];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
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
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Not found');
      }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function main() {
  if (existsSync(OUT_DIR)) {
    for (const name of (await import('node:fs')).readdirSync(OUT_DIR)) {
      if (/^a3-.*\.png$/.test(name)) rmSync(path.join(OUT_DIR, name));
    }
  }
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(SHEET_DIR, { recursive: true });

  const { server, port } = await startServer();
  const base = `http://127.0.0.1:${port}/`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

  const captures = [];
  const capture = async (name, query, {
    width = 1440, height = 900, fullPage = false, group = 'Today', theme = 'dark', state = '', description = '', before = null,
  } = {}) => {
    await page.setViewportSize({ width, height });
    await page.goto(`${base}${PREVIEW_PATH}?embed=1${query ? `&${query}` : ''}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(120);
    if (before) { await before(page); await page.waitForTimeout(140); }
    const file = `a3-${name}.png`;
    await page.screenshot({ path: path.join(OUT_DIR, file), fullPage });
    captures.push({
      file: `${REL_OUT}/${file}`, name, group, width, height, fullPage, theme, state,
      description, syntheticDataOnly: true,
    });
  };

  // ── Today: three styles, nav alternatives, themes, states, breakpoints ──────
  await capture('today-performance-1440', '', { group: 'Today', description: 'Today · Performance · five-item preferred nav · contextual barbell hero, compact Brief, Today/28-day readiness columns, 7-day strip, cards.' });
  await capture('today-performance-1440-full', '', { fullPage: true, group: 'Today', description: 'Today · Performance full page (modules + preserved cards).' });
  await capture('today-athletic-1440', 'todayStyle=athletic', { group: 'Today · Styles', description: 'Today · Athletic style with bold editorial hero and compact stats.' });
  await capture('today-overview-1440', 'todayStyle=overview', { group: 'Today · Styles', description: 'Today · Overview style, text-led without artwork.' });
  await capture('today-art-off-1440', 'art=off', { group: 'Today · Styles', description: 'Today · artwork off; decision and Brief unchanged.' });
  await capture('today-four-nav-1440', 'nav=four', { group: 'Today · Navigation', description: 'Today · four-tab alternative with prominent History action and Settings gear; five-item candidate remains preferred.' });
  await capture('today-light-1440', 'theme=light', { group: 'Today · Themes', theme: 'light', description: 'Today · Light theme.' });
  await capture('today-black-1440', 'theme=black', { group: 'Today · Themes', theme: 'black', description: 'Today · AMOLED black theme.' });
  await capture('today-active-1440', 'scenario=active', { group: 'Today · States', state: 'active', description: 'Today · active workout resume offered first.' });
  await capture('today-reduced-1440', 'scenario=reduced', { group: 'Today · States', state: 'reduced', description: 'Today · reduced-training state with recovery artwork topic and conservative Brief.' });
  await capture('today-disabled-1440', 'scenario=disabled', { group: 'Today · States', state: 'disabled', description: 'Today · disabled modules show explicit gates without deleting data.' });
  await capture('today-noplan-1440', 'scenario=noplan', { group: 'Today · States', state: 'no plan', description: 'Today · no active plan empty state.' });
  await capture('today-missed-1440', 'scenario=missed', { group: 'Today · States', state: 'missed', description: 'Today · missed session stays distinct in strip.' });
  await capture('today-390', '', { width: 390, height: 844, fullPage: true, group: 'Today · Breakpoints', description: 'Today · 390px full page.' });
  await capture('today-390-viewport', '', { width: 390, height: 844, group: 'Today · Breakpoints', description: 'Today · 390px first viewport: decision + Brief + readiness + full 7-day strip above fixed nav.' });
  await capture('today-athletic-390', 'todayStyle=athletic', { width: 390, height: 844, fullPage: true, group: 'Today · Styles', description: 'Today · 390px Athletic style.' });
  await capture('today-overview-390', 'todayStyle=overview', { width: 390, height: 844, fullPage: true, group: 'Today · Styles', description: 'Today · 390px Overview style, no artwork.' });
  await capture('today-four-nav-390', 'nav=four', { width: 390, height: 844, fullPage: true, group: 'Today · Navigation', description: 'Today · 390px four-tab alternative.' });
  await capture('today-412-viewport', '', { width: 412, height: 915, group: 'Today · Breakpoints', description: 'Today · 412px first viewport.' });
  await capture('today-768', '', { width: 768, height: 1024, group: 'Today · Breakpoints', description: 'Today · 768px tablet.' });
  await capture('today-320', '', { width: 320, height: 720, fullPage: true, group: 'Today · Breakpoints', description: 'Today · 320px narrow phone, no horizontal overflow.' });
  await capture('today-text200-390', 'text=200', { width: 390, height: 844, fullPage: true, group: 'Today · Accessibility', description: 'Today · 390px at 200% text.' });
  await capture('today-light-390', 'theme=light&accent=custom&custom=%23ff5500', { width: 390, height: 844, fullPage: true, group: 'Today · Themes', theme: 'light', description: 'Today · 390px Light + custom accent #ff5500.' });
  await capture('today-390-black', 'theme=black', { width: 390, height: 844, fullPage: true, group: 'Today · Themes', theme: 'black', description: 'Today · 390px AMOLED black.' });

  // ── Analytics: all nine areas at 390 / 412 / 768 / 1440 ─────────────────────
  const breakpoints = [
    { label: '390', width: 390, height: 844 },
    { label: '412', width: 412, height: 915 },
    { label: '768', width: 768, height: 1024 },
    { label: '1440', width: 1440, height: 900 },
  ];
  for (const bp of breakpoints) {
    for (const area of AREAS) {
      await capture(`analytics-${area}-${bp.label}`, `screen=analytics&range=12w&area=${area}`, {
        width: bp.width, height: bp.height, fullPage: bp.label === '390' || bp.label === '1440',
        group: `Analytics · ${bp.label}`, description: `Analytics · ${area} · ${bp.label}px · 12 completed weeks · previous-period series and comparison readout.`,
      });
    }
  }
  await capture('analytics-overview-1440-light', 'screen=analytics&range=12w&theme=light', { theme: 'light', group: 'Analytics · Themes', description: 'Analytics Overview · Light theme.' });
  await capture('analytics-overview-390-black', 'screen=analytics&range=12w&theme=black', { width: 390, height: 844, fullPage: true, theme: 'black', group: 'Analytics · Themes', description: 'Analytics Overview · 390px AMOLED black.' });
  await capture('analytics-overview-390-light', 'screen=analytics&range=12w&theme=light', { width: 390, height: 844, fullPage: true, theme: 'light', group: 'Analytics · Themes', description: 'Analytics Overview · 390px Light.' });
  await capture('analytics-overview-390-200', 'screen=analytics&range=12w&text=200', { width: 390, height: 844, fullPage: true, group: 'Analytics · Accessibility', description: 'Analytics Overview · 390px at 200% text.' });
  await capture('analytics-strength-390-200', 'screen=analytics&range=12w&area=strength&text=200', { width: 390, height: 844, fullPage: true, group: 'Analytics · Accessibility', description: 'Analytics Strength · 390px at 200% text.' });

  // Chart comparison detail states: selected metrics, table, compare off, partial, all, no previous data.
  await capture('analytics-overview-compare-1440', 'screen=analytics&range=12w', {
    group: 'Analytics · Comparisons', description: 'Overview chart comparison · solid current vs dashed previous, exact current/previous dates, values/delta/percentage, supporting metrics.',
  });
  await capture('analytics-overview-readout-390', 'screen=analytics&range=12w', {
    width: 390, height: 844, fullPage: true, group: 'Analytics · Comparisons', description: 'Overview 390px comparison readout with exact dates and change.',
  });
  await capture('analytics-overview-table-1440', 'screen=analytics&range=12w', {
    group: 'Analytics · Comparisons', description: 'Overview all-values/previous-period table and methodology disclosure expanded.',
    before: async (p) => { await p.locator('[data-chart-id="overview-time"] [data-chart-table] > summary').click(); await p.waitForTimeout(120); },
  });
  await capture('analytics-overview-compare-off-1440', 'screen=analytics&range=12w', {
    group: 'Analytics · Comparisons', description: 'Compare-previous off hides dashed previous series and comparison readout without losing current values.',
    before: async (p) => { await p.locator('[data-chart-id="overview-time"] [data-action="chart-compare"]').click(); await p.waitForTimeout(120); },
  });
  await capture('analytics-overview-selected-load-1440', 'screen=analytics&range=12w', {
    group: 'Analytics · Selected metrics', description: 'Overview supporting metric selected: Known RPE load series/readout.',
    before: async (p) => { await p.locator('[data-chart-id="overview-time"] .ad-chart__metric-btn[data-index="1"]').click(); await p.waitForTimeout(120); },
  });
  await capture('analytics-load-previous-1440', 'screen=analytics&range=12w&area=load', {
    fullPage: true, group: 'Analytics · Comparisons', description: 'Load full-history ATL/CTL/TSB with previous-period snapshot (previous ATL 317.9) and contributions.',
  });
  await capture('analytics-load-previous-390', 'screen=analytics&range=12w&area=load', {
    width: 390, height: 844, fullPage: true, group: 'Analytics · Comparisons', description: 'Load 390px previous snapshot readout.',
  });
  await capture('analytics-overview-all-1440', 'screen=analytics&range=all', {
    group: 'Analytics · Comparisons', description: 'All-time range: no previous period (honest, no fake zero line).',
  });
  await capture('analytics-overview-partial-390', 'screen=analytics&range=custom&start=2026-12-21&end=2026-12-24', {
    width: 390, height: 844, fullPage: true, group: 'Analytics · Comparisons', description: 'Partial custom period labelled with aligned equal-length previous window.',
  });
  await capture('analytics-recovery-no-previous-1440', 'screen=analytics&range=12w&area=recovery', {
    group: 'Analytics · Comparisons', description: 'Recovery previous bucket with no readings: honest gap/no-data legend rather than zero-fill.',
  });
  await capture('analytics-disclosure-1440', 'screen=analytics&range=12w&area=strength', {
    fullPage: true, group: 'Analytics · Depth', description: 'Strength methodology/disclosure expanded with technical sources.',
    before: async (p) => { await p.locator('[data-area-disclosure] > summary').click(); await p.waitForTimeout(120); },
  });

  // Strength selected metric / muscle map / goals detail / drilldown.
  await capture('analytics-strength-volume-selected-1440', 'screen=analytics&range=12w&area=strength', {
    group: 'Analytics · Selected metrics', description: 'Strength supporting metric Working volume selected on primary chart with previous comparison.',
    before: async (p) => { await p.locator('.ad-support-metric[data-action="chart-metric"]', { hasText: 'Volume' }).first().click(); await p.waitForTimeout(140); },
  });
  await capture('analytics-strength-muscle-1440', 'screen=analytics&range=12w&area=strength', {
    fullPage: true, group: 'Analytics · Muscle map', description: 'Strength licensed front/back muscle map, selector, direct/indirect credits and contributing exercises.',
  });
  await capture('analytics-strength-muscle-chest-1440', 'screen=analytics&range=12w&area=strength&muscle=chest', {
    fullPage: true, group: 'Analytics · Muscle map', description: 'Strength muscle map with Chest selected and canonical exercise contributions.',
  });
  await capture('analytics-golden-overview-1440', 'scenario=golden&screen=analytics&range=30d&area=overview', {
    fullPage: true, state: 'golden', group: 'Volume reproductions', description: 'Golden reproduction · Overview External volume 2,502.5 kg / 5 working sets · 60 reps.',
  });
  await capture('analytics-golden-overview-390', 'scenario=golden&screen=analytics&range=30d&area=overview', {
    width: 390, height: 844, fullPage: true, state: 'golden', group: 'Volume reproductions', description: 'Golden reproduction · Overview 390px 2,502.5 kg total.',
  });
  for (const [slug, lift] of [['bench', 'Barbell Bench Press'], ['dumbbell', 'Dumbbell Bench Press'], ['lunge', 'Dumbbell One Arm Lunge'], ['squat', 'Barbell Back Squat']]) {
    await capture(`analytics-golden-${slug}-1440`, `scenario=golden&screen=analytics&range=30d&area=strength&exercise=${encodeURIComponent(lift)}`, {
      fullPage: true, state: 'golden', group: 'Volume reproductions', description: `Golden reproduction · ${lift} canonical volume/sets/reps and muscle map.`,
    });
  }
  await capture('analytics-golden-lunge-390', 'scenario=golden&screen=analytics&range=30d&area=strength&exercise=Dumbbell%20One%20Arm%20Lunge', {
    width: 390, height: 844, fullPage: true, state: 'golden', group: 'Volume reproductions', description: 'Golden reproduction · 390px structured drop lunge 640 kg / 36 reps / 1 working set.',
  });
  await capture('analytics-golden-lunge-volume-readout-1440', 'scenario=golden&screen=analytics&range=30d&area=strength&exercise=Dumbbell%20One%20Arm%20Lunge', {
    fullPage: true, state: 'golden', group: 'Volume reproductions', description: 'Golden reproduction · lunge volume metric selected (640 kg readout).',
    before: async (p) => {
      await p.locator('.ad-support-metric[data-action="chart-metric"]', { hasText: 'Volume' }).first().click();
      await p.waitForTimeout(140);
    },
  });
  await capture('analytics-golden-lunge-drilldown-1440', 'scenario=golden&screen=analytics&range=30d&area=strength&exercise=Dumbbell%20One%20Arm%20Lunge', {
    state: 'golden', group: 'Drilldowns', description: 'Golden reproduction · lunge chart point drilldown (640 kg, 36 reps, contributing set/session).',
    before: async (p) => {
      await p.locator('[data-chart-id="strength-e1rm"] [data-action="chart-drilldown"]').scrollIntoViewIfNeeded();
      await p.locator('[data-chart-id="strength-e1rm"] [data-action="chart-drilldown"]').click();
      await p.waitForTimeout(180);
    },
  });
  await capture('analytics-golden-muscle-glutes-1440', 'scenario=golden&screen=analytics&range=30d&area=strength&muscle=glutes', {
    fullPage: true, state: 'golden', group: 'Volume reproductions', description: 'Golden reproduction · muscle map glutes showing Dumbbell One Arm Lunge 1 set / 640 kg.',
  });

  // Drilldowns and flows.
  await capture('flow-chart-drilldown-1440', 'screen=analytics&range=12w', {
    group: 'Drilldowns', description: 'Chart point drilldown sheet with contributing records, exact dates and comparison.',
    before: async (p) => { await p.locator('[data-chart-id="overview-time"] [data-action="chart-drilldown"]').click(); await p.waitForTimeout(180); },
  });
  await capture('flow-chart-drilldown-390', 'screen=analytics&range=12w', {
    width: 390, height: 844, group: 'Drilldowns', description: 'Chart point drilldown sheet on 390px.',
    before: async (p) => { await p.locator('[data-chart-id="overview-time"] [data-action="chart-drilldown"]').click(); await p.waitForTimeout(180); },
  });
  await capture('flow-strength-drilldown-1440', 'screen=analytics&range=12w&area=strength', {
    group: 'Drilldowns', description: 'Strength e1RM drilldown: selected period/exercise sets, session link, method.',
    before: async (p) => { await p.locator('[data-chart-id="strength-e1rm"] [data-action="chart-drilldown"]').scrollIntoViewIfNeeded(); await p.locator('[data-chart-id="strength-e1rm"] [data-action="chart-drilldown"]').click(); await p.waitForTimeout(180); },
  });
  await capture('flow-strength-drilldown-390', 'screen=analytics&range=12w&area=strength', {
    width: 390, height: 844, group: 'Drilldowns', description: 'Strength e1RM drilldown on 390px.',
    before: async (p) => { await p.locator('[data-chart-id="strength-e1rm"] [data-action="chart-drilldown"]').scrollIntoViewIfNeeded(); await p.locator('[data-chart-id="strength-e1rm"] [data-action="chart-drilldown"]').click(); await p.waitForTimeout(180); },
  });
  await capture('flow-brief-why-1440', '', {
    group: 'Info sheets', description: 'Training Brief Why sheet: reasons, programme target, provenance; technical provenance collapsed.',
    before: async (p) => { await p.locator('.ad-brief [data-action="open-briefing"]').click(); await p.waitForTimeout(160); },
  });
  await capture('flow-brief-why-390', '', {
    width: 390, height: 844, group: 'Info sheets', description: 'Training Brief Why sheet on 390px.',
    before: async (p) => { await p.locator('.ad-brief [data-action="open-briefing"]').click(); await p.waitForTimeout(160); },
  });
  await capture('flow-readiness-390', '', {
    width: 390, height: 844, group: 'Info sheets', description: 'Readiness sheet: scale, freshness, source precedence and missing/stale inputs.',
    before: async (p) => { await p.locator('[data-readiness-panel] [data-action="open-readiness"]').click(); await p.waitForTimeout(160); },
  });
  await capture('flow-load-sheet-390', 'screen=history', {
    width: 390, height: 844, group: 'Info sheets', description: 'History load explanation sheet with plain-language load range context.',
    before: async (p) => { await p.locator('[data-action="open-load"][data-scope="week"]').first().click(); await p.waitForTimeout(160); },
  });
  await capture('flow-customise-1440', '', {
    group: 'Info sheets', description: 'Personalise preview sheet: appearance, five/four nav, Today styles/artwork, indicators, cards.',
    before: async (p) => { await p.locator('[data-action="open-customise"]').click(); await p.waitForTimeout(160); },
  });
  await capture('flow-customise-390', '', {
    width: 390, height: 844, group: 'Info sheets', description: 'Personalise preview sheet on 390px.',
    before: async (p) => { await p.locator('[data-action="open-customise"]').click(); await p.waitForTimeout(160); },
  });
  await capture('flow-history-filter-390', 'screen=history&filter=running&q=Easy', {
    width: 390, height: 844, fullPage: true, group: 'History', description: 'History filter/search URL persistence and exact-record rows on 390px.',
  });
  await capture('flow-history-day-sheet-390', 'screen=history&date=2026-12-24', {
    width: 390, height: 844, group: 'History', description: 'History day sheet planned vs recorded on 390px.',
    before: async (p) => { await p.locator('.ad-bar[data-date="2026-12-24"]').scrollIntoViewIfNeeded(); await p.locator('.ad-bar[data-date="2026-12-24"]').click(); await p.waitForTimeout(160); },
  });
  await capture('flow-history-activity-390', 'screen=history', {
    width: 390, height: 844, group: 'History', description: 'History activity contribution/provenance sheet on 390px.',
    before: async (p) => { await p.locator('#adContent [data-action="open-activity"]').first().click(); await p.waitForTimeout(160); },
  });

  // ── Gallery + manifest ─────────────────────────────────────────────────────
  const manifest = {
    generatedBy: 'scripts/athlete-dashboard-042-a3-capture.mjs',
    phase: '0.42 Phase A.3',
    syntheticDataOnly: true,
    referenceStatus: {
      status: 'BLOCKED / UNVERIFIED',
      requestedArchive: 'OpenHybrid-042-Reference.zip',
      requestedUrl: 'https://openhybrid-studio-42-mx.blackbatch2.chatgpt.site/',
      finding: 'Archive not present at ~/Downloads/OpenHybrid-042-Reference.zip or other searched owner locations; live URL returns HTTP 401. previous/ and original/ historical material was not substituted; A.1 captures are historical before-context only.',
    },
    captures,
  };
  writeFileSync(path.join(OUT_DIR, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const groups = [...new Set(captures.map((entry) => entry.group))];
  const gallery = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OpenHybrid 0.42 A.3 — visual evidence</title>
<style>body{font:14px/1.5 system-ui,sans-serif;margin:0;padding:24px;background:#f6f7f5;color:#17211d}h1{margin:0 0 6px}p{max-width:1000px}.note{padding:12px 14px;border:1px solid #d9a441;background:#fff7e6;border-radius:10px;margin:12px 0}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px}figure{margin:0;background:#fff;border:1px solid #d9dedb;border-radius:12px;padding:10px}img{width:100%;height:auto;display:block;border:1px solid #e4e8e6;border-radius:8px;background:#0d1412}figcaption{margin-top:8px;font-size:12px}code{font-size:11px;color:#4f5d57}h2{margin-top:30px;border-top:1px solid #ccd4d0;padding-top:16px}a{color:#0a6c62}</style></head><body>
<h1>Athlete Dashboard 0.42 Phase A.3 — synthetic visual evidence</h1>
<p><strong>${captures.length} captures</strong> · synthetic data only · read-only preview · R0 reference archive missing so visual parity is <strong>BLOCKED / UNVERIFIED</strong>. <a href="../sheets/index.html">Open before/reference/after comparison sheets</a> · <a href="manifest.json">manifest.json</a></p>
<div class="note"><strong>R0 blocked:</strong> ${manifest.referenceStatus.finding}</div>
${groups.map((group) => `<h2>${group}</h2><div class="grid">${captures.filter((entry) => entry.group === group).map((entry) => `<figure><a href="${entry.name}.png"><img loading="lazy" src="${entry.name}.png" alt="${entry.description.replace(/"/g, '&quot;')}"></a><figcaption><b>${entry.name}</b> · ${entry.width}×${entry.height}${entry.fullPage ? ' full page' : ' viewport'}${entry.theme !== 'dark' ? ` · ${entry.theme}` : ''}<br>${entry.description}<br><code>${entry.file}</code></figcaption></figure>`).join('')}</div>`).join('\n')}
</body></html>`;
  writeFileSync(path.join(OUT_DIR, 'index.html'), gallery);

  // ── Before / Reference (blocked) / After comparison sheets ────────────────
  const a1 = (name) => `../../previews/${name}`;
  const shot = (name) => `../previews/a3-${name}.png`;
  const rowsByWidth = {
    1440: [
      ['Today · Performance', a1('today-1440.png'), shot('today-performance-1440'), 'Compact contextual barbell hero, compact Brief, Today/28-day readiness columns, strip and cards.'],
      ['Today · Athletic', a1('today-1440.png'), shot('today-athletic-1440'), 'Preserved Athletic editorial composition with compact stats.'],
      ['Today · Overview', a1('today-1440.png'), shot('today-overview-1440'), 'Preserved text-led Overview without artwork.'],
      ['Today · artwork off', a1('today-1440.png'), shot('today-art-off-1440'), 'Activity artwork off without changing the decision.'],
      ['Analytics · Overview', a1('progress-1440.png'), shot('analytics-overview-1440'), 'Compact range/area selector, hero metric + change, chart with previous-period series/readout.'],
      ['Analytics · Strength', a1('progress-1440.png'), shot('analytics-strength-1440'), 'Canonical strength accounting, selectable metrics, muscle map, drilldown.'],
      ['Analytics · Load', a1('progress-1440.png'), shot('analytics-load-1440'), 'Full-history ATL/CTL/TSB with previous snapshot.'],
      ...AREAS.filter((area) => !['overview', 'strength', 'load'].includes(area)).map((area) => [`Analytics · ${area}`, a1('progress-1440.png'), shot(`analytics-${area}-1440`), `Analytics ${area} · previous-period series + comparison table/drilldown.`]),
      ['Chart comparison · readout/table', a1('progress-1440.png'), shot('analytics-overview-table-1440'), 'All-values table with current + previous + change columns expanded.'],
      ['Chart comparison · selected metric', a1('progress-1440.png'), shot('analytics-overview-selected-load-1440'), 'Supporting metric selection switches chart series/readout.'],
      ['Volume reproduction · 2,502.5 kg', a1('progress-1440.png'), shot('analytics-golden-overview-1440'), 'Golden fixture: canonical 2,502.5 kg / 60 reps / 5 working sets.'],
      ['Volume reproduction · 640 kg lunge', a1('progress-1440.png'), shot('analytics-golden-lunge-1440'), 'Structured drop lunge 640 kg / 36 reps / 1 working set end-to-end.'],
      ['Muscle map', a1('progress-1440.png'), shot('analytics-strength-muscle-1440'), 'Licensed muscle map direct/indirect credits and accessible table.'],
      ['Drilldown', a1('progress-1440.png'), shot('analytics-golden-lunge-drilldown-1440'), 'Strength chart drilldown with canonical working volume/reps and session link.'],
      ['Disclosure / methodology', a1('progress-1440.png'), shot('analytics-disclosure-1440'), 'Expandable calculation & data notes with technical provenance.'],
    ],
    390: [
      ['Today · Performance', a1('today-390.png'), shot('today-390-viewport'), '390px first viewport: action + Brief + readiness + full 7-day strip above fixed nav.'],
      ['Today · Athletic', a1('today-390.png'), shot('today-athletic-390'), '390px Athletic style.'],
      ['Today · Overview', a1('today-390.png'), shot('today-overview-390'), '390px Overview style without art.'],
      ['Today · 200% text', a1('text200-today-390.png'), shot('today-text200-390'), '390px at 200% text reflow.'],
      ...AREAS.map((area) => [`Analytics · ${area}`, a1('progress-390.png'), shot(`analytics-${area}-390`), `Analytics ${area} · 390px first viewport/chart + previous comparison.`]),
      ['Volume reproduction · 2,502.5 kg', a1('progress-390.png'), shot('analytics-golden-overview-390'), '390px golden Overview 2,502.5 kg.'],
      ['Volume reproduction · 640 kg lunge', a1('progress-390.png'), shot('analytics-golden-lunge-390'), '390px golden lunge 640 kg / 36 reps.'],
      ['Muscle map', a1('progress-390.png'), shot('analytics-strength-390'), '390px strength muscle map/accessible selector.'],
      ['Chart comparison · readout', a1('progress-390.png'), shot('analytics-overview-readout-390'), '390px full comparison readout with exact current/previous dates and change.'],
      ['Drilldown', a1('progress-390.png'), shot('flow-chart-drilldown-390'), '390px chart drilldown sheet.'],
      ['Load previous snapshot', a1('progress-390.png'), shot('analytics-load-previous-390'), '390px Load previous-period snapshot and readout.'],
    ],
    412: [
      ['Today · 412px', a1('today-412.png'), shot('today-412-viewport'), '412px Today first viewport.'],
      ...AREAS.map((area) => [`Analytics · ${area}`, a1('progress-412.png'), shot(`analytics-${area}-412`), `Analytics ${area} · 412px.`]),
    ],
    768: [
      ['Today · 768px', a1('today-768.png'), shot('today-768'), '768px Today tablet layout.'],
      ...AREAS.map((area) => [`Analytics · ${area}`, a1('progress-768.png'), shot(`analytics-${area}-768`), `Analytics ${area} · 768px.`]),
    ],
  };
  const sheetHtml = (width) => {
    const rows = rowsByWidth[width] || [];
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>A.3 comparison sheet · ${width}px</title>
<style>body{font:13px/1.45 system-ui,sans-serif;margin:0;padding:20px;background:#f4f6f4;color:#17211d}h1{margin:0 0 4px}.note{padding:10px 12px;border:1px solid #d9a441;background:#fff7e6;border-radius:9px;margin:10px 0 16px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:14px}.card{background:#fff;border:1px solid #d5dcd8;border-radius:12px;padding:10px}.cols{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}.col{min-width:0}.col h3{font-size:11px;text-transform:uppercase;letter-spacing:.06em;margin:0 0 4px;color:#5b6863}.col img{width:100%;height:auto;border:1px solid #e2e8e5;border-radius:6px;background:#0d1412}.blocked{display:flex;align-items:center;justify-content:center;text-align:center;min-height:120px;padding:8px;border:1px dashed #c48a1e;border-radius:6px;background:#fff7e6;color:#6b4c12;font-size:11px}.caption{margin-top:6px;font-size:11px;color:#4d5a55}code{font-size:10px;color:#5b6863}</style></head><body>
<h1>Before / Reference / After — ${width}px</h1>
<div class="note"><strong>R0 reference status: BLOCKED / UNVERIFIED.</strong> OpenHybrid-042-Reference.zip is absent and the live URL returns HTTP 401. The reference column is deliberately blocked; A.1 captures are historical before-context only and were never substituted as the A.3 reference. ${rows.length} comparisons · all synthetic data.</div>
<div class="grid">${rows.map(([title, beforePath, afterPath, desc]) => `<section class="card"><h2 style="font-size:13px;margin:0 0 6px">${title}</h2><div class="cols">
<div class="col"><h3>Before · A.1 historical</h3><img loading="lazy" src="${beforePath}" alt="A.1 historical before ${title}"></div>
<div class="col"><h3>Reference · A.3</h3><div class="blocked"><div><b>BLOCKED</b><br>OpenHybrid-042-Reference.zip missing; live URL HTTP 401. Not substituted with A.1.</div></div></div>
<div class="col"><h3>After · A.3 preview</h3><img loading="lazy" src="${afterPath}" alt="A.3 after ${title}"></div>
</div><div class="caption">${desc}<br><code>${afterPath.replace('../', '')}</code></div></section>`).join('')}</div>
<p><a href="../previews/index.html">Full A.3 gallery</a> · <a href="index.html">All sheets</a></p></body></html>`;
  };
  for (const width of [390, 412, 768, 1440]) {
    writeFileSync(path.join(SHEET_DIR, `compare-${width}.html`), sheetHtml(width));
  }
  const sheetsIndex = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>A.3 comparison sheets</title>
<style>body{font:14px/1.5 system-ui,sans-serif;margin:0;padding:24px;background:#f4f6f4;color:#17211d}.note{padding:12px 14px;border:1px solid #d9a441;background:#fff7e6;border-radius:10px;max-width:900px}ul{max-width:900px}li{margin:6px 0}</style></head><body>
<h1>Athlete Dashboard 0.42 Phase A.3 — before / reference / after comparison sheets</h1>
<div class="note"><b>R0 reference status: BLOCKED / UNVERIFIED.</b> The requested OpenHybrid-042-Reference.zip is not present and the live URL returns HTTP 401. Reference cells are explicit blocked panels; A.1 captures are historical before-context only. Rerun <code>node scripts/athlete-dashboard-042-a3-capture.mjs</code> after the archive is supplied.</div>
<ul><li><a href="compare-390.html">390px comparison sheet</a> — Today styles + all nine Analytics areas + volume reproductions + drilldowns</li>
<li><a href="compare-412.html">412px comparison sheet</a> — Today + all nine Analytics areas</li>
<li><a href="compare-768.html">768px comparison sheet</a> — Today + all nine Analytics areas</li>
<li><a href="compare-1440.html">1440px comparison sheet</a> — Today styles, all nine Analytics areas, chart comparisons, selected metrics, volume reproductions, muscle maps, drilldowns, disclosure</li>
<li><a href="../previews/index.html">A.3 preview gallery (${captures.length} captures)</a></li></ul>
<p>Before sources: <code>docs/design/athlete-dashboard-0.42/previews/</code> (A.1 historical). After sources: <code>${REL_OUT}/</code>. Sheets: <code>${REL_SHEET}/</code>.</p></body></html>`;
  writeFileSync(path.join(SHEET_DIR, 'index.html'), sheetsIndex);

  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log(`Wrote ${captures.length} A.3 captures, gallery/manifest and 4 comparison sheets (390/412/768/1440). Reference status: BLOCKED.`);
}

main().catch((error) => { console.error(error); process.exit(1); });
