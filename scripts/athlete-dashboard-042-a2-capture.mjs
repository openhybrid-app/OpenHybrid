// =============================================================================
// OpenHybrid 0.42 Phase A.2 — visual evidence capture + indexed gallery
// -----------------------------------------------------------------------------
// Renders the isolated Phase A.2 preview with synthetic data only, captures the
// before/reference/after evidence set into docs/design/athlete-dashboard-0.42/
// phase-a2/previews/ and writes manifest.json + index.html. The new A.2
// reference archive is unavailable (missing upload + live URL HTTP 401), so
// new-reference parity is explicitly marked BLOCKED / unverified here.
//
//   node scripts/athlete-dashboard-042-a2-capture.mjs
// =============================================================================
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-a2/previews');
const REL_OUT = 'docs/design/athlete-dashboard-0.42/phase-a2/previews';
const PREVIEW_PATH = 'prototype/athlete-dashboard-0.42-a2/';
const A1_PREVIEW_PATH = 'docs/design/athlete-dashboard-0.42/previews/';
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

const mobileStaticNav = async (page) => {
  await page.addStyleTag({ content: '.ad-nav{position:static !important;} .ad-main{padding-bottom:1.25rem !important;}' });
};
const openDetails = async (page, selectors = []) => {
  for (const selector of selectors) {
    const locator = page.locator(selector);
    const count = await locator.count();
    for (let index = 0; index < count; index += 1) {
      const item = locator.nth(index);
      const open = await item.evaluate((node) => node.hasAttribute('open')).catch(() => false);
      if (!open) await item.locator('summary').first().click().catch(() => {});
    }
  }
  await page.waitForTimeout(120);
};

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  // Keep deterministic capture set: remove only prior generated A2 PNGs in this directory.
  for (const name of readdirSync(OUT_DIR)) if (/^a2-.*\.png$/.test(name) || name === 'manifest.json' || name === 'index.html') {
    // keep index/manifest until rewritten below; PNGs from prior run removed
    if (/^a2-.*\.png$/.test(name)) { try { writeFileSync(path.join(OUT_DIR, name), ''); } catch { /* noop */ } }
  }

  const { server, port } = await startServer();
  const base = `http://127.0.0.1:${port}/`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const manifest = {
    generatedBy: 'scripts/athlete-dashboard-042-a2-capture.mjs',
    phase: '0.42 Phase A.2',
    syntheticDataOnly: true,
    generatedFromCommitNote: 'Regenerate from the verified Phase A.2 branch head; images are synthetic-data evidence only.',
    referenceStatus: {
      status: 'BLOCKED / UNVERIFIED',
      requestedArchive: 'OpenHybrid-042-Reference.zip',
      requestedUrl: 'https://openhybrid-studio-42-mx.blackbatch2.chatgpt.site/',
      finding: 'Archive was not present in uploads/filesystem; live URL returns HTTP 401 (ChatGPT sign-in). New-reference visual parity could not be inspected.',
      beforeReference: 'A.1 owner-supplied HTML mockup + A.1 preview gallery (historical/reference for before-state only)',
      beforeGallery: '../previews/index.html',
    },
    captures: [],
  };
  const captures = [];
  const capture = async (name, query, {
    width = 1440, height = 900, fullPage = true, group = 'Today', theme = 'dark', state = '', description = '', before = null, viewportOnly = false,
  } = {}) => {
    await page.setViewportSize({ width, height });
    await page.goto(`${base}${PREVIEW_PATH}?embed=1${query ? `&${query}` : ''}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(160);
    if (before) await before(page);
    await page.waitForTimeout(140);
    const file = `a2-${name}.png`;
    await page.screenshot({ path: path.join(OUT_DIR, file), fullPage: fullPage && !viewportOnly });
    const entry = {
      file: `${REL_OUT}/${file}`,
      name,
      group,
      width,
      height,
      fullPage: fullPage && !viewportOnly,
      theme,
      state,
      description,
      syntheticDataOnly: true,
    };
    manifest.captures.push(entry);
    captures.push(entry);
  };

  // ── Today + navigation/styles/states/themes/responsive ─────────────────────
  await capture('today-performance-1440', '', { group: 'Today', description: 'Today · Performance style · five-item nav · Training Brief, readiness provenance, strip, metrics, preserved modules (dark, 1440).' });
  await capture('today-athletic-1440', 'todayStyle=athletic', { group: 'Today', description: 'Today · Athletic style with bold editorial hero and compact stats.' });
  await capture('today-overview-1440', 'todayStyle=overview', { group: 'Today', description: 'Today · Overview style, text-led without hero artwork.' });
  await capture('today-four-nav-1440', 'nav=four', { group: 'Today', description: 'Today · four primary tabs (Home, Train, Analytics as Progress label, Plans) + prominent History action + Settings gear; internal Progress ID/deep links preserved; fifth tab not assumed.' });
  await capture('today-art-off-1440', 'art=off', { group: 'Today', description: 'Today · activity artwork off (decision/brief unchanged).' });
  await capture('today-light-1440', 'theme=light', { group: 'Today · Themes', theme: 'light', description: 'Today · Light theme, Performance style.' });
  await capture('today-black-1440', 'theme=black', { group: 'Today · Themes', theme: 'black', description: 'Today · AMOLED black theme.' });
  await capture('today-four-light-390', 'nav=four&theme=light', { width: 390, height: 844, before: mobileStaticNav, group: 'Today · Mobile', theme: 'light', description: 'Today · 390px · four tabs + prominent History · Light · full page (static nav for evidence layout).' });
  await capture('today-performance-390', '', { width: 390, height: 844, before: mobileStaticNav, group: 'Today · Mobile', description: 'Today · 390px · Performance style full page.' });
  await capture('today-performance-390-viewport', '', { width: 390, height: 844, fullPage: false, group: 'Today · Mobile', description: 'Today · 390px viewport with fixed bottom navigation and safe-area clearance.' });
  await capture('today-athletic-390', 'todayStyle=athletic', { width: 390, height: 844, before: mobileStaticNav, group: 'Today · Mobile', description: 'Today · 390px Athletic style.' });
  await capture('today-overview-390', 'todayStyle=overview', { width: 390, height: 844, before: mobileStaticNav, group: 'Today · Mobile', description: 'Today · 390px Overview style, no artwork.' });
  await capture('today-320', '', { width: 320, height: 720, before: mobileStaticNav, group: 'Today · Responsive', description: 'Today · 320px narrow phone; no horizontal document overflow.' });
  await capture('today-412', '', { width: 412, height: 915, before: mobileStaticNav, group: 'Today · Responsive', description: 'Today · 412px phone.' });
  await capture('today-768', '', { width: 768, height: 1024, group: 'Today · Responsive', description: 'Today · 768px tablet.' });
  await capture('today-text200-390', 'text=200', { width: 390, height: 844, before: mobileStaticNav, group: 'Today · Responsive', description: 'Today · 390px at 200% text; reflows without horizontal overflow.' });
  await capture('today-custom-accent-390', 'theme=light&accent=custom&custom=%23ff5500', { width: 390, height: 844, before: mobileStaticNav, group: 'Today · Themes', theme: 'light', description: 'Today · Light + custom accent #ff5500 (Studio 3 appearance owner).' });
  await capture('today-active-1440', 'scenario=active', { group: 'Today · States', state: 'active', description: 'Today · active workout: Resume workout offered first in hero and Training Brief.' });
  await capture('today-active-390', 'scenario=active', { width: 390, height: 844, before: mobileStaticNav, group: 'Today · States', state: 'active', description: 'Today · 390px active resume.' });
  await capture('today-reduced-1440', 'scenario=reduced', { group: 'Today · States', state: 'reduced', description: 'Today · reduced training from existing returnPlan; explicit conservative banner and recovery artwork topic.' });
  await capture('today-disabled-1440', 'scenario=disabled', { group: 'Today · States', state: 'disabled', description: 'Today · disabled modules: explicit gates/notices, data preserved.' });
  await capture('today-noplan-390', 'scenario=noplan', { width: 390, height: 844, before: mobileStaticNav, group: 'Today · States', state: 'no plan', description: 'Today · no active plan: honest empty state and Choose a plan CTA.' });
  await capture('today-rest-390', 'scenario=rest', { width: 390, height: 844, before: mobileStaticNav, group: 'Today · States', state: 'rest', description: 'Today · planned rest day.' });
  await capture('today-missed-1440', 'scenario=missed', { group: 'Today · States', state: 'missed', description: 'Today · missed Monday session stays labelled Missed in last-7 strip, never completed.' });
  await capture('today-empty-1440', 'scenario=empty', { group: 'Today · States', state: 'empty', description: 'Today · empty synthetic state with no plan/sessions/readings.' });
  await capture('today-partial-390', 'scenario=partial', { width: 390, height: 844, before: mobileStaticNav, group: 'Today · States', state: 'partial', description: 'Today · partial data: baseline-building readiness, missing signals not scored poor.' });
  await capture('today-stale-390', 'scenario=stale', { width: 390, height: 844, before: mobileStaticNav, group: 'Today · States', state: 'stale', description: 'Today · stale provider signals: readiness not scored, freshness shown.' });
  await capture('today-unrated-390', 'scenario=unrated', { width: 390, height: 844, before: mobileStaticNav, group: 'Today · States', state: 'unrated', description: 'Today · unrated effort stays unknown/partial, never zero.' });

  // ── Sheets and flows (viewport) ────────────────────────────────────────────
  await capture('flow-brief-why-1440', '', { fullPage: false, group: 'Flows & Sheets', description: 'Training Brief · Why this brief sheet (local reasons, programme target, provenance, no AI/cloud).', before: async (p) => { await p.locator('.ad-brief [data-action="open-briefing"]').first().click(); await p.waitForTimeout(160); } });
  await capture('flow-notification-entry-390', '', { width: 390, height: 844, fullPage: false, group: 'Flows & Sheets', description: 'Notification entry demo sheet (local context; no permission/network/storage).', before: async (p) => { await p.locator('[data-action="notification-entry"]').first().click(); await p.waitForTimeout(160); } });
  await capture('flow-active-resume-1440', 'scenario=active', { fullPage: false, group: 'Flows & Sheets', state: 'active', description: 'Active workout · Resume read-only Train sheet with return/lifecycle contract explained.', before: async (p) => { await p.locator('.ad-hero .ad-cta').click(); await p.waitForTimeout(160); } });
  await capture('flow-customise-1440', '', { fullPage: false, group: 'Flows & Sheets', description: 'Personalise sheet: appearance, nav proposal switch, Today style/artwork, configurable indicators, optional Today cards.', before: async (p) => { await p.locator('[data-action="open-customise"]').first().click(); await p.waitForTimeout(160); } });
  await capture('flow-customise-390', '', { width: 390, height: 844, fullPage: false, group: 'Flows & Sheets', description: 'Personalise sheet on 390px phone.', before: async (p) => { await p.locator('[data-action="open-customise"]').first().click(); await p.waitForTimeout(160); } });
  await capture('flow-settings-sheet-1440', '', { fullPage: false, group: 'Flows & Sheets', description: 'Settings gear sheet: registry counts/categories preserved (read-only; no production writes).', before: async (p) => { await p.locator('.ad-settings-gear').click(); await p.waitForTimeout(160); } });
  await capture('flow-chart-drilldown-1440', 'screen=analytics&range=12w', { fullPage: false, group: 'Flows & Sheets', description: 'Chart point drilldown sheet with contributing records, comparison and canonical explanation.', before: async (p) => { await p.locator('[data-action="chart-drilldown"]').first().scrollIntoViewIfNeeded(); await p.locator('[data-action="chart-drilldown"]').first().click(); await p.waitForTimeout(160); } });
  await capture('flow-strength-e1rm-drilldown-1440', 'screen=analytics&area=strength&range=12w&exercise=Barbell%20Bench%20Press', { fullPage: false, group: 'Flows & Sheets', description: 'Strength e1RM point drilldown: selected period/exercise, supporting sets, session link, e1RM method/disclosure.', before: async (p) => { await p.locator('[data-chart-id="strength-e1rm"] [data-action="chart-drilldown"]').scrollIntoViewIfNeeded(); await p.locator('[data-chart-id="strength-e1rm"] [data-action="chart-drilldown"]').click(); await p.waitForTimeout(180); } });
  await capture('flow-activity-contribution-1440', 'screen=history', { fullPage: false, group: 'Flows & Sheets', description: 'Canonical activity contribution sheet from History: included once, source/provenance, missing evidence, limitations, motorised/duplicate context.', before: async (p) => { await p.locator('#adContent [data-action="open-activity"]').first().click(); await p.waitForTimeout(180); } });
  await capture('flow-readiness-390', '', { width: 390, height: 844, fullPage: false, group: 'Flows & Sheets', description: 'Readiness detail sheet on 390px: scale, freshness, source precedence, usual range, gaps.', before: async (p) => { await p.locator('[data-action="open-readiness"]').first().click(); await p.waitForTimeout(160); } });

  // ── History ────────────────────────────────────────────────────────────────
  await capture('history-1440', 'screen=history', { group: 'History', description: 'History · calendar week 21–27 Dec 2026: training bars, mix, session load, unified history, search/filter, duplicates note.' });
  await capture('history-390', 'screen=history', { width: 390, height: 844, before: mobileStaticNav, group: 'History · Mobile', description: 'History · 390px.' });
  await capture('history-320', 'screen=history', { width: 320, height: 720, before: mobileStaticNav, group: 'History · Responsive', description: 'History · 320px.' });
  await capture('history-light-1440', 'screen=history&theme=light', { group: 'History · Themes', theme: 'light', description: 'History · Light theme.' });
  await capture('history-planning-current-1440', 'screen=history&scenario=planning', { group: 'History · States', state: 'mixed plan/recorded', description: 'History · current week mixed plan/recorded (Morning walk recorded + planned Upper A).', before: async (p) => { await p.locator('[data-action="week-current"]').click(); await p.waitForTimeout(220); } });
  await capture('flow-history-day-sheet-1440', 'screen=history&date=2026-12-24', { fullPage: false, group: 'Flows & Sheets', description: 'History day sheet: planned vs recorded, recorded sessions, load/coverage, rest/outstanding semantics.', before: async (p) => { await p.locator('[data-action="open-day"][data-date="2026-12-24"]').first().click(); await p.waitForTimeout(170); } });
  await capture('flow-history-planning-day-390', 'screen=history&scenario=planning', { width: 390, height: 844, fullPage: false, group: 'Flows & Sheets', state: 'mixed plan/recorded', description: 'History planning day sheet on 390px: recorded Morning walk and outstanding planned Upper A shown separately.', before: async (p) => { await p.locator('[data-action="week-current"]').click(); await p.waitForTimeout(220); await p.locator('[data-action="open-day"][data-date="2026-12-28"]').first().click(); await p.waitForTimeout(180); } });

  // ── Analytics: nine areas + states/themes/responsive ───────────────────────
  await capture('analytics-overview-1440', 'screen=analytics&range=12w', { group: 'Analytics', description: 'Analytics · Overview · 12 completed weeks: totals, equal previous comparison, interactive time chart with readout and all-values table, mix, disclosure.' });
  await capture('analytics-overview-390', 'screen=analytics&range=12w', { width: 390, height: 844, before: mobileStaticNav, group: 'Analytics · Mobile', description: 'Analytics · Overview · 390px.' });
  await capture('analytics-overview-320', 'screen=analytics&range=12w', { width: 320, height: 720, before: mobileStaticNav, group: 'Analytics · Responsive', description: 'Analytics · Overview · 320px.' });
  await capture('analytics-overview-412', 'screen=analytics&range=12w', { width: 412, height: 915, before: mobileStaticNav, group: 'Analytics · Responsive', description: 'Analytics · Overview · 412px.' });
  await capture('analytics-overview-768', 'screen=analytics&range=12w', { width: 768, height: 1024, group: 'Analytics · Responsive', description: 'Analytics · Overview · 768px tablet.' });
  await capture('analytics-overview-light-1440', 'screen=analytics&range=12w&theme=light', { group: 'Analytics · Themes', theme: 'light', description: 'Analytics · Overview · Light theme.' });
  await capture('analytics-strength-1440', 'screen=analytics&area=strength&range=12w&exercise=Barbell%20Bench%20Press&muscle=triceps', { group: 'Analytics', description: 'Analytics · Strength · 12 weeks: e1RM precision, volume/sets, actual goals, licensed front/back interactive muscle map, direct/indirect credits, contributing exercises, accessible table and disclosure.', before: async (p) => { await openDetails(p, ['[data-muscle-table]']); } });
  await capture('analytics-strength-390', 'screen=analytics&area=strength&range=12w', { width: 390, height: 844, before: mobileStaticNav, group: 'Analytics · Mobile', description: 'Analytics · Strength · 390px (map, selector, chart, tables).' });
  await capture('analytics-strength-light-1440', 'screen=analytics&area=strength&range=12w&theme=light', { group: 'Analytics · Themes', theme: 'light', description: 'Analytics · Strength · Light theme with licensed muscle map and interactive charts.' });
  await capture('analytics-strength-selected-point-1440', 'screen=analytics&area=strength&range=12w&exercise=Barbell%20Bench%20Press', { group: 'Analytics', description: 'Analytics · Strength selected e1RM data point + readout + expanded all-values table/sets method (clicked point, supporting sets).', before: async (p) => { await p.locator('[data-chart-id="strength-e1rm"] [data-action="chart-pick"][data-index="6"]').click(); await p.waitForTimeout(80); await openDetails(p, ['[data-chart-id="strength-e1rm"] [data-chart-table]']); } });
  await capture('analytics-strength-text200-390', 'screen=analytics&area=strength&range=12w&text=200', { width: 390, height: 844, before: mobileStaticNav, group: 'Analytics · Responsive', description: 'Analytics · Strength · 390px at 200% text; selectors/tables/charts reflow without document overflow.' });
  await capture('analytics-load-1440', 'screen=analytics&area=load&range=12w', { group: 'Analytics', description: 'Analytics · Load · 12 weeks: ATL/CTL overlay chart, TSB balance view, coverage, baseline/recovery context, session contributions verified with canonical EWMA owner.' });
  await capture('analytics-conditioning-1440', 'screen=analytics&area=conditioning&range=12w', { group: 'Analytics', description: 'Analytics · F45 & Conditioning: class counts, duration, known load coverage, missing HR zones/provider load honest, focus mix.' });
  await capture('analytics-running-1440', 'screen=analytics&area=running&range=12w', { group: 'Analytics', description: 'Analytics · Running: 72 km, pace, HR, cadence, efficiency, best efforts from recorded splits, splits by run, walks separate, other sports discoverable, maps preserved in shipped owner.' });
  await capture('analytics-recovery-1440', 'screen=analytics&area=recovery&range=30d', { group: 'Analytics', description: 'Analytics · Recovery: sleep h+m, baseline, source/freshness, completeness, sleep consistency, aligned training rows (descriptive only).' });
  await capture('analytics-body-1440', 'screen=analytics&area=body&range=1y', { group: 'Analytics', description: 'Analytics · Body · 1Y: measured-only entered waist/tape/body fat, weight trend gaps shown not zero-filled, no inferred composition.' });
  await capture('analytics-motorsport-1440', 'screen=analytics&area=motorsport&range=12w', { group: 'Analytics', description: 'Analytics · Motorsport: motorised duration/recorded distance/physiology separate from human-powered metrics; unknown load/zones honest.' });
  await capture('analytics-consistency-1440', 'screen=analytics&area=consistency&range=30d', { group: 'Analytics', description: 'Analytics · Consistency · 30D: 92% plan adherence from 12/13 due occurrences, upcoming not missed, no fixed five-session denominator, extra activities separate.' });
  await capture('analytics-consistency-4w-390', 'screen=analytics&area=consistency&range=4w', { width: 390, height: 844, before: mobileStaticNav, group: 'Analytics · Mobile', description: 'Analytics · Consistency · 4 completed weeks on 390px.' });
  await capture('analytics-disabled-module-1440', 'screen=analytics&scenario=disabled&area=running&range=12w', { group: 'Analytics · States', state: 'disabled modules', description: 'Analytics · gated Running area when module is off: clear module-off state, no deleted data, overview still available.' });
  await capture('analytics-empty-1440', 'screen=analytics&scenario=empty&range=7d', { group: 'Analytics · States', state: 'empty', description: 'Analytics · empty state: honest no-data range and missing disclosures, no fabricated zero/insight.' });
  await capture('analytics-recovery-gaps-1440', 'screen=analytics&area=body&scenario=partial&range=7d', { group: 'Analytics · States', state: 'partial', description: 'Analytics · Body partial state: no entered body fat/waist, absent values labelled not recorded; gaps not zero.' });
  await capture('analytics-custom-range-1440', 'screen=analytics&range=custom&start=2026-12-21&end=2026-12-27', { group: 'Analytics', description: 'Analytics · custom inclusive range 21–27 Dec 2026: 5h 15m / 1,455 pts known / 6 sessions, equal-length 14–20 Dec previous window.' });

  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  if (errors.length) throw new Error(`Capture encountered console/page errors: ${errors.join(' | ')}`);

  const beforeAfter = [
    { key: 'today', title: 'Today', before: `${A1_PREVIEW_PATH}today-1440.png`, after: `${REL_OUT}/a2-today-performance-1440.png`, beforeLabel: 'Before · A.1 preview (historical before-state)', afterLabel: 'After · A.2 preview (Performance, five-item nav, Training Brief + provenance)' },
    { key: 'history', title: 'History', before: `${A1_PREVIEW_PATH}week-1440.png`, after: `${REL_OUT}/a2-history-1440.png`, beforeLabel: 'Before · A.1 Week preview', afterLabel: 'After · A.2 History with planned vs recorded semantics' },
    { key: 'progress', title: 'Progress → Analytics', before: `${A1_PREVIEW_PATH}progress-1440.png`, after: `${REL_OUT}/a2-analytics-overview-1440.png`, beforeLabel: 'Before · A.1 Progress screen', afterLabel: 'After · A.2 Analytics hub (nine areas, expanded ranges)' },
    { key: 'strength', title: 'Strength analytics', before: `${A1_PREVIEW_PATH}compare-today-1440.png`, after: `${REL_OUT}/a2-analytics-strength-1440.png`, beforeLabel: 'Reference context · A.1 owner mockup comparison (historical, NOT A.2 reference)', afterLabel: 'After · A.2 Strength + interactive muscle map' },
  ];
  const historicalA1 = ['today-1440.png', 'light-today-1440.png', 'week-1440.png', 'progress-1440.png', 'empty-today-390.png', 'text200-progress-390.png'];
  manifest.beforeReference = {
    gallery: '../previews/index.html',
    beforeImages: beforeAfter,
    historicalA1Images: historicalA1.map((name) => `${A1_PREVIEW_PATH}${name}`),
    newA2ReferenceAvailable: false,
    note: 'A.1 owner-supplied mockup and preview captures are historical before/reference only. No A.2 reference images exist because the A.2 archive/live URL are unavailable (blocked).',
  };
  writeFileSync(path.join(OUT_DIR, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  const esc = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const groups = [...new Set(captures.map((entry) => entry.group))];
  const escRel = (rel) => path.relative(path.join(ROOT, REL_OUT), path.join(ROOT, rel)).split(path.sep).join('/');
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>OpenHybrid 0.42 Phase A.2 · visual evidence gallery</title>
<style>
  :root { color-scheme: dark; --bg:#0b1110; --panel:#121d1a; --panel-2:#182622; --line:#273f38; --text:#eef6f3; --muted:#9bb1aa; --accent:#47dfbd; --warn:#ffd27a; }
  * { box-sizing: border-box; } body { margin:0; background:var(--bg); color:var(--text); font:15px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif; }
  main { width:min(1440px,94%); margin:0 auto; padding:32px 0 72px; } h1 { font-size:clamp(1.8rem,4vw,2.8rem); letter-spacing:-.04em; margin:.25rem 0 .4rem; }
  h2 { margin:2.4rem 0 .4rem; font-size:1.35rem; letter-spacing:-.02em; border-bottom:1px solid var(--line); padding-bottom:.45rem; }
  h3 { margin:1.3rem 0 .4rem; font-size:1rem; color:var(--muted); text-transform:uppercase; letter-spacing:.08em; }
  p { max-width:100ch; color:var(--muted); } .eyebrow { color:var(--accent); font-weight:750; letter-spacing:.11em; text-transform:uppercase; font-size:.72rem; }
  .notice { border:1px solid var(--warn); background:color-mix(in srgb,var(--warn) 12%, var(--panel)); border-radius:14px; padding:14px 16px; margin:16px 0; color:var(--text); }
  .notice b { color:var(--warn); } .meta { display:flex; flex-wrap:wrap; gap:8px; margin:14px 0; } .pill { border:1px solid var(--line); border-radius:999px; padding:4px 10px; font-size:.75rem; color:var(--muted); background:var(--panel); }
  .pill.ok { border-color:var(--accent); color:var(--accent); } .pill.blocked { border-color:var(--warn); color:var(--warn); }
  nav.toc { display:flex; flex-wrap:wrap; gap:8px; margin:14px 0 4px; } nav.toc a { color:var(--accent); text-decoration:none; border:1px solid var(--line); border-radius:999px; padding:6px 10px; background:var(--panel); font-size:.78rem; }
  .compare { display:grid; grid-template-columns:1fr 1fr; gap:14px; margin:14px 0 22px; } .compare figure { margin:0; border:1px solid var(--line); border-radius:14px; background:var(--panel); padding:10px; }
  .compare figure.reference-block { display:flex; flex-direction:column; justify-content:center; min-height:220px; border-style:dashed; border-color:var(--warn); } .compare figcaption { font-size:.78rem; color:var(--muted); margin-bottom:8px; } .compare figcaption b { color:var(--text); display:block; font-size:.9rem; }
  .compare img { display:block; width:100%; height:auto; border-radius:10px; border:1px solid var(--line); background:#0c1211; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(280px,1fr)); gap:16px; }
  figure.card { margin:0; background:var(--panel); border:1px solid var(--line); border-radius:14px; padding:10px; display:flex; flex-direction:column; gap:8px; min-width:0; }
  figure.card a { display:block; background:#0c1211; border-radius:10px; overflow:hidden; border:1px solid var(--line); }
  figure.card img { display:block; width:100%; height:auto; }
  figure.card figcaption { font-size:.8rem; color:var(--muted); line-height:1.45; } figure.card figcaption b { display:block; color:var(--text); font-size:.86rem; overflow-wrap:anywhere; }
  .tags { display:flex; flex-wrap:wrap; gap:5px; } .tag { font-size:.66rem; border:1px solid var(--line); border-radius:999px; padding:2px 7px; color:var(--muted); }
  .small { font-size:.76rem; color:var(--muted); } a { color:var(--accent); } code { color:var(--text); }
  @media (max-width:760px) { .compare { grid-template-columns:1fr; } main { padding-top:20px; } }
</style></head>
<body><main>
  <div class="eyebrow">OpenHybrid · Athlete Dashboard 0.42 · Phase A.2</div>
  <h1>Before / reference / after visual evidence</h1>
  <p>Isolated read-only Phase A.2 preview with deterministic synthetic data only. Every "after" capture below comes from <code>prototype/athlete-dashboard-0.42-a2/</code> at real Chromium widths 320 / 390 / 412 / 768 / 1440 in dark, light and AMOLED, plus 200% text and states. No production file, schema, version, signing or release asset was changed.</p>
  <div class="meta"><span class="pill ok">${captures.length} A.2 after captures</span><span class="pill">Synthetic data only</span><span class="pill blocked">A.2 reference: BLOCKED / unverified</span><span class="pill">Before gallery: <a href="../previews/index.html">A.1 previews</a></span><span class="pill"><a href="../phase-a2/feature-parity-matrix.md">P0 feature parity matrix</a></span></div>
  <div class="notice"><b>New A.2 reference unavailable — visual parity unverified.</b> The requested <code>OpenHybrid-042-Reference.zip</code> was not present in the uploaded files or filesystem search, and <code>https://openhybrid-studio-42-mx.blackbatch2.chatgpt.site/</code> returns HTTP 401 (ChatGPT sign-in). The Phase A.2 implementation follows the written requirements and preserves the Studio language; it is <b>not</b> claimed as pixel-parity to the missing A.2 reference. Owner action: provide the archive or an accessible capture and rerun comparison.</div>
  <div class="notice" style="border-color:var(--line)"><b style="color:var(--accent)">Reference/before context.</b> The A.1 owner-supplied HTML mockup and A.1 preview captures remain in the preserved A.1 gallery and are used here only as historical before/reference context. The "Strength analytics" before slot uses the A.1 owner-mockup comparison and is explicitly <b>not</b> the A.2 reference. New A.2 reference: <b>not available (blocked)</b>.</div>
  <nav class="toc" aria-label="Gallery sections"><a href="#before-after">Before → after</a>${groups.map((group) => `<a href="#group-${esc(group.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}">${esc(group)}</a>`).join('')}</nav>

  <h2 id="before-after">Before → after (preserved A.1 vs A.2)</h2>
  ${beforeAfter.map((pair) => `<h3>${esc(pair.title)}</h3><div class="compare">
    <figure><figcaption><b>${esc(pair.beforeLabel)}</b><code>${esc(pair.before)}</code></figcaption><a href="${esc(escRel(pair.before))}"><img src="${esc(escRel(pair.before))}" alt="${esc(pair.beforeLabel)}" loading="lazy"></a></figure>
    <figure><figcaption><b>${esc(pair.afterLabel)}</b><code>${esc(pair.after)}</code></figcaption><a href="${esc(escRel(pair.after))}"><img src="${esc(escRel(pair.after))}" alt="${esc(pair.afterLabel)}" loading="lazy"></a></figure>
  </div>`).join('')}
  <div class="compare">
    <figure><figcaption><b>Before · A.1 historical owner mockup reference (not A.2 reference)</b><code>${A1_PREVIEW_PATH}reference/owner-mockup.html</code></figcaption><p class="small">Preserved A.1 owner-supplied mockup; the A.1 live URL also required sign-in and the A.1 owner-mockup HTML was used for A.1. See <a href="../previews/compare-today-1440.png">A.1 compare-today-1440.png</a> and <a href="../previews/compare-progress-1440.png">compare-progress-1440.png</a>.</p></figure>
    <figure class="reference-block"><figcaption><b>A.2 reference · BLOCKED / missing input</b><code>OpenHybrid-042-Reference.zip · HTTP 401 live URL</code></figcaption><p class="small">No A.2 reference screens were available to extract or inspect. A.2 visual parity remains <b>unverified</b> until the owner supplies the archive or an accessible capture. Do not treat any after image as reference-parity approval.</p></figure>
  </div>

  <h2>Historical A.1 before evidence (linked from preserved gallery)</h2>
  <div class="grid">${historicalA1.map((name) => `<figure class="card"><a href="${A1_PREVIEW_PATH}${name}"><img src="${A1_PREVIEW_PATH}${name}" alt="A.1 historical before capture ${name}" loading="lazy"></a><figcaption><b>${esc(name)}</b>Before · A.1 preview (historical only)</figcaption></figure>`).join('')}</div>

  <h2>After · Phase A.2 preview captures (${captures.length})</h2>
  ${groups.map((group) => `<h2 id="group-${esc(group.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}">${esc(group)} <span class="small">(${captures.filter((entry) => entry.group === group).length})</span></h2><div class="grid">${captures.filter((entry) => entry.group === group).map((entry) => `<figure class="card" id="${esc(entry.name)}">
    <a href="${esc(path.basename(entry.file))}"><img src="${esc(path.basename(entry.file))}" alt="${esc(entry.description)}" loading="lazy"></a>
    <figcaption><b>${esc(entry.name)}</b>${esc(entry.description)}
      <div class="tags"><span class="tag">${entry.width}×${entry.height}</span><span class="tag">${esc(entry.theme)}</span>${entry.state ? `<span class="tag">${esc(entry.state)}</span>` : ''}<span class="tag">${entry.fullPage ? 'full page' : 'viewport/sheet'}</span></div>
    </figcaption>
  </figure>`).join('')}</div>`).join('\n')}
  <p class="small" style="margin-top:32px">Generated by <code>scripts/athlete-dashboard-042-a2-capture.mjs</code>. Machine-readable capture index: <a href="manifest.json">manifest.json</a>. Gallery/browser checks: <code>scripts/athlete-dashboard-042-a2-browser-check.mjs</code>. Reference status: blocked/unverified; no fabricated reference imagery is included.</p>
</main></body></html>`;
  writeFileSync(path.join(OUT_DIR, 'index.html'), html);
  console.log(`Captured ${captures.length} Phase A.2 PNGs into ${REL_OUT}.`);
  console.log('A.2 reference status: BLOCKED / UNVERIFIED (missing archive + HTTP 401 live URL).');
}

main().catch((error) => { console.error(error); process.exit(1); });
