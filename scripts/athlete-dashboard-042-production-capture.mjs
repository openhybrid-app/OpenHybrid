// =============================================================================
// OpenHybrid 0.42 — comprehensive Phase B.1 production visual evidence capture
// -----------------------------------------------------------------------------
// Synthetic fixtures only. Boots the REAL shipped app and records production
// renders plus comparison sheets for independent review:
//   docs/design/athlete-dashboard-0.42/phase-b/previews/
//   docs/design/athlete-dashboard-0.42/phase-b/previews/sheets/
//   docs/design/athlete-dashboard-0.42/phase-b/previews/index.html + manifest.json
//
//   node scripts/athlete-dashboard-042-production-capture.mjs
// =============================================================================
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildA2State, PREVIEW_TODAY, PREVIEW_TIMEZONE as TZ } from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';
import { defaultStudio3Prefs, STUDIO3_ACCENTS } from '../js/theme/tokens.studio3.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-b/previews');
const SHEETS = path.join(OUT, 'sheets');
const ACCENTS = path.join(OUT, 'accents');
const STORAGE_KEY = 'hybrid_engine_v2_state';
const CLOCK = Date.parse(`${PREVIEW_TODAY}T10:00:00+11:00`);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
const clone = (v) => JSON.parse(JSON.stringify(v));

function seed({ scenario = 'experienced', experience = 'next', mode = 'dark', accent = 'teal', mutate = null, intro = false } = {}) {
  const state = buildA2State(scenario);
  state.schemaVersion = 24;
  state.settings = state.settings && typeof state.settings === 'object' ? state.settings : {};
  state.settings.onboardingComplete = true;
  state.settings.sex = state.settings.sex || 'male';
  state.settings.name = state.settings.name || 'Alex';
  state.weeks = state.weeks && typeof state.weeks === 'object' ? state.weeks : {};
  state.prGoals = state.prGoals && typeof state.prGoals === 'object' ? state.prGoals : {};
  const ui = state.settings.ui && typeof state.settings.ui === 'object' ? state.settings.ui : {};
  if (intro) {
    const { dashboard: _removed, ...rest } = ui;
    state.settings.ui = rest;
  } else if (experience === 'next') {
    state.settings.ui = { ...ui, dashboard: { ...(ui.dashboard || {}), experience: 'next' } };
  } else {
    state.settings.ui = { ...ui, dashboard: { ...(ui.dashboard || {}), experience: 'classic' } };
  }
  if (mode) {
    const prefs = defaultStudio3Prefs();
    prefs.appearance.mode = mode;
    prefs.appearance.accent = accent;
    state.settings.studio3 = prefs;
    state.settings.theme = mode === 'light' ? 'light' : 'dark';
  }
  if (typeof mutate === 'function') mutate(state);
  return state;
}

const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const file = path.resolve(ROOT, rel);
    if (file !== ROOT && !file.startsWith(`${ROOT}${path.sep}`)) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const PORT = server.address().port;
const BASE = `http://127.0.0.1:${PORT}/`;
const runtime = await resolveChromium();
if (!runtime) { server.close(); process.exit(0); }
const browser = await runtime.chromium.launch({ headless: true, executablePath: runtime.executablePath });
await mkdir(SHEETS, { recursive: true });
await mkdir(ACCENTS, { recursive: true });
for (const dir of [OUT, SHEETS, ACCENTS]) {
  for (const name of await readdir(dir).catch(() => [])) {
    if (/^(b1-|sheet-)/.test(name) && /\.png$/.test(name)) await rm(path.join(dir, name), { force: true });
  }
}

const captures = [];
async function capture(name, opts = {}, steps = null, meta = {}) {
  const state = seed(opts);
  const width = opts.width || 390; const height = opts.height || 844;
  const context = await createBrowserContext(browser, { viewport: { width, height }, preserveDashboardPreference: true, timezoneId: TZ, colorScheme: opts.mode === 'light' ? 'light' : 'dark' });
  await context.addInitScript(({ seedState, key }) => { try { localStorage.setItem(key, JSON.stringify(seedState)); } catch { /* isolated */ } }, { seedState: state, key: STORAGE_KEY });
  await context.addInitScript(pinClock, CLOCK);
  const errors = []; const external = [];
  const page = await context.newPage();
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('request', (req) => { const u = new URL(req.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname) && !['data:', 'blob:'].includes(u.protocol)) external.push(req.url()); });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-home.active', { timeout: 15000 });
  await page.waitForTimeout(360);
  if (steps) await steps(page, context);
  await page.waitForTimeout(160);
  const file = `${name}.png`;
  if (meta.element) {
    await page.locator(meta.element).first().screenshot({ path: path.join(OUT, file) });
  } else {
    await page.screenshot({ path: path.join(OUT, file), fullPage: meta.fullPage === true });
  }
  if (errors.length || external.length) throw new Error(`${name}: page errors ${JSON.stringify(errors)} external ${JSON.stringify(external)}`);
  await context.close();
  if (meta.manifest !== false) captures.push({ file: `previews/${file}`, name, group: meta.group || 'Production', width, height, description: meta.description || '', requirements: meta.requirements || [], syntheticDataOnly: true });
  console.log(`captured ${file}`);
  return file;
}

const clickAnalytics = async (page) => { await page.locator('.bottom-nav [data-target="analytics"]').click(); await page.waitForSelector('.dsh-analytics'); await page.waitForTimeout(250); };
const openArea = async (page, area) => { await page.locator(`[data-dsh-action="area"][data-area="${area}"]`).click(); await page.waitForTimeout(300); };
const openCustomise = async (page) => { await page.locator('[data-dsh-action="open-customise"]').first().click(); await page.waitForSelector('#dshDialog[open]'); await page.waitForTimeout(220); };
const openSettingsAppearance = async (page) => {
  await page.locator('.dsh [data-action="open-settings"]').first().click();
  await page.waitForSelector('#settingsOverlay.active');
  await page.locator('[data-action="open-settings-category"][data-context="personalisation"]').click();
  await page.waitForTimeout(220);
  await page.locator('[data-action="open-settings-page"], [data-action="open-settings-result"]').filter({ hasText: 'Appearance & Personalisation' }).first().click();
  await page.waitForTimeout(300);
  await page.locator('[data-s3-dashboard]').first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(160);
};
const addLongNames = (state) => {
  state.settings.name = 'Alexandria-Cassandra Montgomery-Wellington';
  if (state.customPrograms?.[0]) {
    state.customPrograms[0].name = 'Hybrid Strength, Endurance & Long-Horizon Precision Build 2026–27';
    if (state.customPrograms[0].days?.mon) state.customPrograms[0].days.mon.title = 'Upper A · Heavy Press, Rows & Shoulder Accessories';
  }
  const week = Object.values(state.weeks).find((w) => w?.dates?.mon === '2026-12-28') || Object.values(state.weeks).find((w) => w?.sessionTitle);
  if (week) week.sessionTitle = 'Upper A · Heavy Press, Rows & Shoulder Accessories';
};
const addMultiSessionStrip = (state) => {
  state.manualActivities = Array.isArray(state.manualActivities) ? state.manualActivities : [];
  for (const [id, activityType, label, durationSec, startTime] of [
    ['manual_capture_morning', 'walking', 'Morning Walk', 1200, '07:00'],
    ['manual_capture_mobility', 'functional', 'Evening Mobility', 600, '18:00'],
  ]) {
    state.manualActivities.push({
      id, activityType, localDate: '2026-12-27', startTime, durationSec, distanceM: null, rpe: 4,
      intensity: null, notes: '', label, plannedRef: null,
      createdAt: '2026-12-27T07:00:00.000Z', updatedAt: '2026-12-27T07:00:00.000Z', source: 'manual',
    });
  }
};
const addLargeValues = (state) => {
  for (const week of Object.values(state.weeks || {})) {
    for (const day of Object.keys(week?.lifts || {})) {
      const sets = week.lifts[day]?.['Barbell Bench Press'] || week.lifts[day]?.['Barbell Bench Press'];
      if (Array.isArray(sets) && sets[0]) { sets[0].w = '1205.5'; sets[0].r = '10'; sets[0].c = true; break; }
    }
  }
};
const setStrengthMetric = async (page, metric) => {
  await page.locator('[data-dsh-change="strength-metric"]').selectOption(metric);
  await page.waitForTimeout(280);
};

try {
  // ── 1–9: Classic reference, Today, states, themes, layouts ────────────────
  await capture('classic-home-390', { experience: 'classic', width: 390, height: 844 }, null, { group: '1 · Classic vs New', description: 'Classic Home at 390px (explicit Classic preference).', requirements: ['1 Classic Home vs New Today'] });
  await capture('next-home-390-dark', { width: 390, height: 844 }, null, { group: '1 · Classic vs New', description: 'New Today · experienced athlete · Studio dark · 390px first view with branded weight-plate artwork, useful Training Brief, readiness baseline and seven-day strip.', requirements: ['1 Classic Home vs New Today', '2 Today context artwork and hierarchy', '4 Today experienced athlete', '34 Mobile', '36 Dark'] });
  await capture('b1-weekly-strip-multisession-390', { width: 390, height: 844, mutate: addMultiSessionStrip }, null, { group: '12 · History', description: 'Today seven-day strip · multi-session day shows 2× count badge, total duration, clear Logged state and full accessible label; day sheet lists both sessions.', requirements: ['12 History calendar and day detail', '4 Today experienced athlete'] });
  await capture('next-home-412-light', { width: 412, height: 915, mode: 'light' }, null, { group: '36 · Themes', description: 'New Today · Light theme · 412px.', requirements: ['1 Classic Home vs New Today', '4 Today experienced athlete', '36 Light theme'] });
  await capture('next-home-390-black', { width: 390, height: 844, mode: 'black' }, null, { group: '36 · Themes', description: 'New Today · AMOLED black theme · 390px.', requirements: ['36 AMOLED black theme'] });
  await capture('next-home-1440-dark', { width: 1440, height: 900 }, null, { group: '35 · Desktop', description: 'New Today · desktop 1440px · cohesive editorial hierarchy, artwork subordinate to content.', requirements: ['1 Classic Home vs New Today', '3 Today responsive composition', '35 Desktop layouts'] });
  await capture('next-home-768', { width: 768, height: 1024 }, null, { group: '34 · Tablet', description: 'New Today · tablet 768px.', requirements: ['34 Tablet layouts'] });
  await capture('next-home-1024', { width: 1024, height: 768 }, null, { group: '34 · Tablet', description: 'New Today · tablet/laptop 1024px.', requirements: ['34 Tablet layouts'] });
  await capture('next-home-empty-390', { scenario: 'noplan', width: 390, height: 844 }, null, { group: '5 · New user', description: 'New Today · new user with no plan or history · honest empty state.', requirements: ['5 Today new user'] });
  await capture('next-home-active-390', { scenario: 'active', width: 390, height: 844 }, null, { group: '6 · Active resume', description: 'New Today · active workout resume retained first.', requirements: ['6 Active workout resume'] });
  await capture('next-home-rest-390', { scenario: 'rest', width: 390, height: 844 }, null, { group: '7 · Recovery', description: 'New Today · rest/recovery day with recovery artwork.', requirements: ['7 Rest and recovery day'] });
  await capture('next-home-reduced-390', { scenario: 'reduced', width: 390, height: 844 }, null, { group: '8 · Reduced training', description: 'New Today · reduced-training/returning interruption banner and Training Brief context.', requirements: ['8 Reduced-training mode', '10 Training Brief'] });
  await capture('next-home-stale-390', { scenario: 'stale', width: 390, height: 844 }, null, { group: '9 · Stale/missing', description: 'New Today · stale wearable data and missing-signal honesty.', requirements: ['9 Stale and missing data'] });
  await capture('next-home-long-names-390', { width: 390, height: 844, mutate: addLongNames }, null, { group: 'Accessibility', description: 'New Today · long programme/session/athlete names reflow without horizontal overflow.', requirements: ['Long programme names'] });
  await capture('next-home-large-values-390', { width: 390, height: 844, mutate: addLargeValues }, null, { group: 'Accessibility', description: 'New Today · large metric values stay contained and legible.', requirements: ['Large metric values'] });
  await capture('next-home-200text-390', { width: 390, height: 844 }, async (page) => { await page.addStyleTag({ content: 'html { font-size: 200% !important; }' }); await page.waitForTimeout(200); }, { group: '37 · Large text', description: 'New Today · 390px at 200% text — reflow with vertical scrolling, no fixed-density compression.', requirements: ['37 Large-text accessibility'] });
  await capture('next-home-200text-390-full', { width: 390, height: 844 }, async (page) => { await page.addStyleTag({ content: 'html { font-size: 200% !important; }' }); await page.waitForTimeout(200); }, { fullPage: true, manifest: false });
  await capture('next-home-landscape-844x390', { width: 844, height: 390 }, null, { group: 'Responsive', description: 'New Today · landscape phone 844×390.', requirements: ['Landscape phone'] });

  // ── 10–12: Brief/Readiness/History dialogs ────────────────────────────────
  await capture('next-brief-why-390', { width: 390, height: 844 }, async (page) => { await page.locator('[data-dsh-action="why"]').click(); await page.waitForSelector('#dshDialog[open]'); await page.waitForTimeout(180); }, { group: '10 · Training Brief & Why', description: 'Training Brief Why sheet — real prescription, previous performance, reasons, provenance and limitations.', requirements: ['10 Training Brief and Why'] });
  await capture('next-readiness-390', { width: 390, height: 844 }, async (page) => { await page.locator('[data-dsh-action="readiness"]').click(); await page.waitForSelector('#dshDialog[open]'); await page.waitForTimeout(180); }, { group: '11 · Readiness', description: 'Readiness detail — score, Today vs 28-day baseline, freshness, source and confidence.', requirements: ['11 Readiness detail'] });
  await capture('next-day-sheet-390', { width: 390, height: 844 }, async (page) => { await page.locator('.dsh-day').nth(3).click(); await page.waitForSelector('#dshDialog[open]'); await page.waitForTimeout(160); }, { group: '12 · History', description: 'Today day detail sheet with recorded and planned sessions and exact History handoff.', requirements: ['12 History calendar and day detail'] });
  await capture('next-history-calendar-390', { width: 390, height: 844 }, async (page) => { await page.locator('#navHistoryItem').click(); await page.waitForSelector('#activitiesScreen', { state: 'visible' }); await page.waitForTimeout(300); }, { group: '12 · History', description: 'Exact-record History calendar overlay opened from the new five-item navigation.', requirements: ['12 History calendar and day detail'] });
  await capture('next-history-day-detail-1440', { width: 1440, height: 900 }, async (page) => { await page.locator('#navHistoryItem').click(); await page.waitForSelector('#activitiesScreen', { state: 'visible' }); await page.waitForTimeout(250); await page.evaluate(() => document.dispatchEvent(new CustomEvent('app:open-activities', { detail: { date: '2026-12-21' } }))); await page.waitForTimeout(320); }, { group: '12 · History', description: 'History day detail on a recorded training date.', requirements: ['12 History calendar and day detail'] });

  // ── 13–25: Analytics areas and states ─────────────────────────────────────
  await capture('b1-analytics-overview-390', { width: 390, height: 844 }, clickAnalytics, { group: '13 · Analytics Overview', description: 'Analytics Overview · compact date controls, selected metric, chart with previous overlay and selected point above the fixed nav.', requirements: ['13 Analytics Overview', '26 Comparison enabled'] });
  await capture('b1-analytics-overview-compare-off-1440', { width: 1440, height: 900 }, async (page) => { await clickAnalytics(page); await page.locator('[data-dsh-action="compare"]').first().click(); await page.waitForTimeout(220); }, { group: '26 · Comparison', description: 'Previous-period comparison disabled — current series/readout remain; dashed previous hidden.', requirements: ['26 Comparison disabled'] });
  await capture('b1-analytics-overview-table-1440', { width: 1440, height: 900 }, async (page) => { await clickAnalytics(page); await page.locator('.dsh-chart-details summary').first().click(); await page.waitForTimeout(220); }, { fullPage: false, group: '27 · Tables', description: 'All-values and previous-period table with method/description disclosure expanded.', requirements: ['27 All-values tables'] });
  await capture('b1-analytics-custom-range-390', { width: 390, height: 844 }, async (page) => { await clickAnalytics(page); await page.locator('[data-dsh-action="range"][data-range="custom"]').click(); await page.waitForSelector('#dshDialog[open]'); await page.waitForTimeout(140); }, { group: '28 · Custom ranges', description: 'Custom inclusive date range dialog.', requirements: ['28 Custom date ranges'] });
  await capture('b1-analytics-custom-range-result-390', { width: 390, height: 844 }, async (page) => {
    await clickAnalytics(page);
    await page.locator('[data-dsh-action="range"][data-range="custom"]').click();
    await page.waitForSelector('#dshDialog[open]');
    await page.locator('#dshRangeStart').fill('2026-12-14');
    await page.locator('#dshRangeEnd').fill('2026-12-20');
    await page.locator('[data-dsh-action="apply-custom-range"]').click();
    await page.waitForTimeout(350);
  }, { group: '28 · Custom ranges', description: 'Applied custom date range with equal-length previous window.', requirements: ['28 Custom date ranges'] });

  const areaMeta = {
    strength: ['14 Analytics Strength', '15 Actual rep-specific progression'],
    load: ['19 Training load'], conditioning: ['20 F45 and conditioning'], running: ['21 Running'], recovery: ['22 Recovery'],
    body: ['23 Body composition'], motorsport: ['24 Motorsport'], consistency: ['25 Consistency'],
  };
  for (const [area, reqs] of Object.entries(areaMeta)) {
    await capture(`b1-analytics-${area}-390`, { width: 390, height: 844 }, async (page) => { await clickAnalytics(page); await openArea(page, area); }, { group: `${area} · Analytics`, description: `Analytics ${area} · production render at 390px with selected metric, chart and discoverable area picker.`, requirements: reqs });
  }
  await capture('b1-analytics-strength-actual-1440', { width: 1440, height: 900 }, async (page) => { await clickAnalytics(page); await openArea(page, 'strength'); }, { group: '15 · Actual progression', description: 'Strength Analytics with actual 5-rep goal selected: observed 105 kg × 5 leads headline/comparison/chart/readout; estimated 1RM stays separately labelled; lifetime/latest/current/previous separated.', requirements: ['14 Analytics Strength', '15 Actual rep-specific progression', '30 Goal management'] });
  await capture('b1-analytics-strength-e1rm-1440', { width: 1440, height: 900 }, async (page) => { await clickAnalytics(page); await openArea(page, 'strength'); await setStrengthMetric(page, 'e1rm'); }, { group: '16 · Estimated progression', description: 'Strength Analytics with Estimated 1RM metric selected — headline, comparison, chart, legend and readout all switch together.', requirements: ['16 Estimated 1RM progression'] });
  await capture('b1-analytics-strength-muscle-map-1440', { width: 1440, height: 900 }, async (page) => { await clickAnalytics(page); await openArea(page, 'strength'); await page.locator('[data-dsh-muscle-map]').scrollIntoViewIfNeeded(); await page.waitForTimeout(180); }, { element: '[data-dsh-muscle-map]', group: '17 · Muscle map', description: 'Muscle map front and back with direct/indirect credits and accessible table.', requirements: ['17 Muscle map front and back'] });
  await capture('b1-analytics-strength-muscle-contribution-1440', { width: 1440, height: 900 }, async (page) => {
    await clickAnalytics(page); await openArea(page, 'strength');
    await page.locator('[data-dsh-muscle-map]').scrollIntoViewIfNeeded();
    await page.locator('[data-dsh-muscle-map] .dsh-chip').nth(1).click(); await page.waitForTimeout(250);
  }, { element: '[data-dsh-muscle-map]', group: '18 · Muscle contribution', description: 'Muscle contribution drilldown for a selected muscle with exercises and contributing session dates.', requirements: ['18 Muscle contribution drilldown'] });
  await capture('next-analytics-load-1440', { width: 1440, height: 900, mode: 'light' }, async (page) => { await clickAnalytics(page); await openArea(page, 'load'); }, { group: '19 · Load', description: 'Training load desktop light theme.', requirements: ['19 Training load', '36 Light theme'] });
  await capture('b1-analytics-strength-390-light', { width: 390, height: 844, mode: 'light' }, async (page) => { await clickAnalytics(page); await openArea(page, 'strength'); }, { group: '36 · Themes', description: 'Strength Analytics · Light theme · 390px.', requirements: ['36 Light theme', '14 Analytics Strength'] });
  await capture('b1-analytics-strength-390-black', { width: 390, height: 844, mode: 'black' }, async (page) => { await clickAnalytics(page); await openArea(page, 'strength'); }, { group: '36 · Themes', description: 'Strength Analytics · AMOLED black theme · 390px.', requirements: ['36 AMOLED black theme'] });
  await capture('b1-analytics-overview-768', { width: 768, height: 1024 }, async (page) => { await clickAnalytics(page); }, { group: '34 · Tablet', description: 'Analytics Overview · tablet 768px with readable chart labels.', requirements: ['34 Tablet layouts', '13 Analytics Overview'] });
  await capture('b1-analytics-overview-1440', { width: 1440, height: 900 }, async (page) => { await clickAnalytics(page); }, { group: '35 · Desktop', description: 'Analytics Overview · desktop 1440px with full-history chart and disclosures.', requirements: ['35 Desktop layouts', '13 Analytics Overview'] });
  await capture('b1-analytics-strength-200text-390', { width: 390, height: 844 }, async (page) => { await clickAnalytics(page); await openArea(page, 'strength'); await page.addStyleTag({ content: 'html { font-size: 200% !important; }' }); await page.waitForTimeout(250); }, { group: '37 · Large text', description: 'Strength Analytics at 200% text — reflow and vertical scrolling, controls remain 44px.', requirements: ['37 Large-text accessibility'] });
  await capture('b1-analytics-strength-320', { width: 320, height: 720 }, async (page) => { await clickAnalytics(page); await openArea(page, 'strength'); }, { group: 'strength · Analytics', description: 'Strength Analytics at 320px — 3×3 full-name category grid, grouped Exercise/Goal/Metric controls and 44px targets without horizontal overflow.', requirements: ['14 Analytics Strength', '34 Mobile', '35 Desktop layouts'] });

  // ── 29–32: Personalisation, goals, appearance, transfer ───────────────────
  await capture('next-personalise-1440', { width: 1440, height: 900 }, openCustomise, { group: '29 · Personalisation', description: 'Personalise dialog: navigation, Today composition, artwork, indicators, cards, goals, portable transfer and reset/experience.', requirements: ['29 Personalisation'] });
  await capture('b1-personalise-goals-1440', { width: 1440, height: 900 }, async (page) => { await openCustomise(page); await page.locator('[data-dsh-goals]').scrollIntoViewIfNeeded(); await page.waitForTimeout(180); }, { element: '[data-dsh-goals]', group: '30 · Goal management', description: 'Strength goal management: actual and estimated goals, legacy prGoals preserved read-only, unit-aware labels.', requirements: ['30 Goal management'] });
  await capture('b1-personalise-transfer-1440', { width: 1440, height: 900 }, async (page) => { await openCustomise(page); await page.locator('[data-dsh-transfer]').scrollIntoViewIfNeeded(); await page.locator('[data-dsh-action="transfer-export-goals"]').click(); await page.waitForTimeout(220); }, { element: '[data-dsh-transfer]', group: '32 · Transfer & restore', description: 'Portable goals/layout transfer: explicit layout opt-in, structured feedback, malformed/empty restore safeguards.', requirements: ['32 Transfer and restore'] });
  await capture('b1-appearance-settings-1440', { width: 1440, height: 900 }, openSettingsAppearance, { group: '31 · Appearance settings', description: 'Settings → Appearance & Personalisation with classic/new dashboard switch, theme, accent and surface controls.', requirements: ['31 Dashboard appearance settings'] });
  await capture('b1-appearance-settings-390', { width: 390, height: 844 }, openSettingsAppearance, { group: '31 · Appearance settings', description: 'Settings Appearance at 390px with dashboard experience switch.', requirements: ['31 Dashboard appearance settings'] });

  // ── 33: Upgrade introduction ──────────────────────────────────────────────
  await capture('b1-upgrade-introduction-390', { width: 390, height: 844, intro: true }, async (page) => { await page.waitForSelector('#dshDialog[open]', { timeout: 6000 }); await page.waitForTimeout(200); }, { group: '33 · Upgrade intro', description: 'One-time non-destructive introduction for an existing installation without explicit dashboard preference: try New or Keep Classic.', requirements: ['33 Upgrade introduction'] });
  await capture('b1-upgrade-introduction-1440', { width: 1440, height: 900, intro: true }, async (page) => { await page.waitForSelector('#dshDialog[open]', { timeout: 6000 }); await page.waitForTimeout(200); }, { group: '33 · Upgrade intro', description: 'Upgrade introduction on desktop; explicit preferences always win and dismissal is remembered.', requirements: ['33 Upgrade introduction'] });

  // ── Accent contact sheet source captures ──────────────────────────────────
  const accentFiles = [];
  for (const accent of STUDIO3_ACCENTS) {
    const file = `accents/${accent.id}.png`;
    const state = seed({ width: 390, height: 420, accent: accent.id });
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 420 }, timezoneId: TZ, colorScheme: 'dark', preserveDashboardPreference: true });
    await context.addInitScript(({ seedState, key }) => localStorage.setItem(key, JSON.stringify(seedState)), { seedState: state, key: STORAGE_KEY });
    await context.addInitScript(pinClock, CLOCK);
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#view-home.active');
    await page.waitForTimeout(380);
    await page.screenshot({ path: path.join(OUT, file) });
    await context.close();
    accentFiles.push({ id: accent.id, name: accent.name, hex: accent.hex, file });
  }
  console.log(`captured ${accentFiles.length} accent renders`);

  // ── Sheets: comparison and contact sheets using real captured images ───────
  const dataUri = async (filePath) => `data:image/png;base64,${(await readFile(path.join(ROOT, filePath))).toString('base64')}`;
  const previewUri = (name) => dataUri(`docs/design/athlete-dashboard-0.42/phase-b/previews/${name}`);
  const readPng = (rel) => dataUri(rel);
  const sheetPage = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 1 });
  async function makeSheet(fileName, html, { width = 1400, height = 900 } = {}) {
    await sheetPage.setViewportSize({ width, height });
    await sheetPage.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      *{box-sizing:border-box} body{margin:0;background:#101412;color:#eef5f2;font:600 13px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:18px}
      h1{font-size:18px;margin:0 0 3px;letter-spacing:-.2px} p{margin:0 0 12px;color:#9ab0a8;font-weight:500;font-size:12px}
      .row{display:flex;gap:12px;align-items:flex-start}.cell{flex:0 0 auto;background:#0a100e;border:1px solid #26332d;border-radius:12px;overflow:hidden}
      .cell h2{font-size:11px;letter-spacing:.08em;text-transform:uppercase;margin:0;padding:7px 10px;color:#bcd1c9;border-bottom:1px solid #26332d;background:#121a17}
      .cell .clip{overflow:hidden;position:relative}.cell img{display:block;max-width:none}
      .grid{display:grid;gap:10px}.card{background:#0a100e;border:1px solid #26332d;border-radius:12px;overflow:hidden}
      .card .cap{font-size:11px;padding:6px 8px;color:#bcd1c9;border-top:1px solid #26332d}.card img{display:block;width:100%;height:auto}
      .meta{font-size:10px;color:#8aa39a;margin-top:6px}
    </style></head><body>${html}</body></html>`, { waitUntil: 'load' });
    await sheetPage.waitForTimeout(120);
    await sheetPage.screenshot({ path: path.join(SHEETS, fileName), fullPage: true });
    captures.push({ file: `previews/sheets/${fileName}`, name: fileName.replace(/\.png$/, ''), group: 'Comparison sheets', width, height: 0, description: 'Composed from real production captures plus available saved reference / A.3.1 preview evidence (R0 archive remains blocked).', requirements: ['Comparison sheet'], syntheticDataOnly: true, sheet: true });
    console.log(`captured sheets/${fileName}`);
  }
  const refToday = await readPng('docs/design/athlete-dashboard-0.42/phase-a3/preview-31/today-390.png');
  const refStrength = await readPng('docs/design/athlete-dashboard-0.42/phase-a3/preview-31/strength-390.png');
  const prodToday = await previewUri('next-home-390-dark.png');
  const prodStrength = await previewUri('next-analytics-strength-390.png');
  const clipLeft = (uri, h = 889) => `<div class="clip" style="width:390px;height:${h}px"><img src="${uri}" style="width:792px;height:${h}px;max-width:none;margin-left:0"></div>`;
  const clipRight = (uri, h = 889) => `<div class="clip" style="width:390px;height:${h}px"><img src="${uri}" style="width:792px;height:${h}px;max-width:none;margin-left:-402px"></div>`;
  const prodCell = (uri, label, w = 390, h = 844) => `<div class="cell"><h2>${label}</h2><div class="clip" style="width:${w}px;height:${Math.max(h, 844)}px"><img src="${uri}" style="width:${w}px;height:auto"></div></div>`;
  await makeSheet('today-reference-vs-production-390.png', `<h1>Today — saved approved reference vs production</h1><p>Left: saved design reference from the available A.3.1 preview-31 comparison sheet (synthetic Avery). Right: production 0.42.0 New Today with the experienced fixture. R0 external archive remains blocked; parity is not claimed.</p><div class="row">${clipLeft(refToday)}${prodCell(prodToday, 'Production · New Today · 390px')}</div>`, { width: 814, height: 930 });
  await makeSheet('today-a31-vs-production-390.png', `<h1>Today — A.3.1 preview vs corrected production</h1><p>A.3.1 interactive preview (right half of the saved comparison sheet) compared with the corrected production render. Datasets and dates are synthetic fixture data.</p><div class="row">${clipRight(refToday)}${prodCell(prodToday, 'Production · New Today · 390px')}</div>`, { width: 814, height: 930 });
  await makeSheet('strength-reference-vs-production-390.png', `<h1>Analytics Strength — saved approved reference vs production</h1><p>Saved design reference (left of the available A.3.1 comparison sheet) vs production Strength Analytics with actual 5-rep goal selected. Production additionally uses the unified selected-metric model (R1) and readable measured chart labels (R4.5).</p><div class="row">${clipLeft(refStrength)}${prodCell(prodStrength, 'Production · Strength · 390px')}</div>`, { width: 814, height: 930 });
  await makeSheet('strength-a31-vs-production-390.png', `<h1>Analytics Strength — A.3.1 preview vs corrected production</h1><p>A.3.1 preview compared with corrected production Strength Analytics (observed 5-rep progression leads; estimated 1RM separate).</p><div class="row">${clipRight(refStrength)}${prodCell(prodStrength, 'Production · Strength · 390px')}</div>`, { width: 814, height: 930 });
  const prodToday768 = await previewUri('next-home-768.png');
  const prodToday1440 = await previewUri('next-home-1440-dark.png');
  await makeSheet('today-mobile-tablet-desktop-sheet.png', `<h1>Today — mobile, tablet and desktop comparison</h1><p>Real production renders at 390px, 768px and 1440px (dark). Mobile first view preserves decision, useful Brief, readiness and all seven days.</p><div class="row">${prodCell(prodToday, 'Mobile · 390', 320, 844)}${prodCell(prodToday768, 'Tablet · 768', 390, 844)}${prodCell(prodToday1440, 'Desktop · 1440', 620, 420)}</div>`, { width: 1400, height: 950 });
  const prodStrength768 = await previewUri('b1-analytics-overview-768.png');
  const prodOverview1440 = await previewUri('b1-analytics-overview-1440.png');
  await makeSheet('analytics-mobile-tablet-desktop-sheet.png', `<h1>Analytics — mobile, tablet and desktop comparison</h1><p>Real production renders: phone first view, tablet and desktop. Charts use measured viewBox widths so labels are readable at each size; methodology moves into disclosures.</p><div class="row">${prodCell(prodStrength, 'Mobile · Overview 390', 320, 844)}${prodCell(prodStrength768, 'Tablet · Overview 768', 390, 844)}${prodCell(prodOverview1440, 'Desktop · Overview 1440', 640, 460)}</div>`, { width: 1400, height: 980 });
  const areas = ['overview', 'strength', 'load', 'conditioning', 'running', 'recovery', 'body', 'motorsport', 'consistency'];
  const areaCards = [];
  for (const area of areas) {
    const uri = area === 'overview' ? await previewUri('b1-analytics-overview-390.png') : area === 'strength' ? await previewUri('next-analytics-strength-390.png') : await previewUri(`b1-analytics-${area}-390.png`);
    areaCards.push(`<div class="card"><img src="${uri}" style="width:100%"><div class="cap">${area}</div></div>`);
  }
  await makeSheet('analytics-nine-areas-mobile-contact-sheet.png', `<h1>All nine Analytics areas — 390×844 production renders</h1><p>Every area preserves its selected metric, comparison, chart, selected point and the 3×3 full-name category grid; no horizontal document overflow.</p><div class="grid" style="grid-template-columns:repeat(3,1fr)">${areaCards.join('')}</div>`, { width: 1280, height: 1000 });
  const accentCards = [];
  for (const accent of accentFiles) {
    const uri = await readPng(`docs/design/athlete-dashboard-0.42/phase-b/previews/${accent.file}`);
    accentCards.push(`<div class="card"><img src="${uri}" style="height:220px;object-fit:cover;object-position:top"><div class="cap">${accent.name} · ${accent.hex}</div></div>`);
  }
  await makeSheet('accents-contact-sheet.png', `<h1>All supported Studio accents — production contact sheet</h1><p>Every registered Studio 3 accent on the shipped New Today dashboard (dark, synthetic fixture).</p><div class="grid" style="grid-template-columns:repeat(4,1fr)">${accentCards.join('')}</div>`, { width: 1400, height: 1000 });
  const themeUris = await Promise.all([
    previewUri('next-home-412-light.png'), previewUri('next-home-390-dark.png'), previewUri('next-home-390-black.png'),
    previewUri('b1-analytics-strength-390-light.png'), previewUri('next-analytics-strength-390.png'), previewUri('b1-analytics-strength-390-black.png'),
  ]);
  await makeSheet('themes-light-dark-amoled-sheet.png', `<h1>Themes — Light, Studio dark and AMOLED black</h1><p>Today (top row) and Strength Analytics (bottom row) in each supported appearance mode. All values retain contrast through Studio tokens.</p><div class="grid" style="grid-template-columns:repeat(3,1fr)">${['Light','Studio dark','AMOLED black','Light Analytics','Dark Analytics','Black Analytics'].map((label, i) => `<div class="card"><img src="${themeUris[i]}" style="height:420px;object-fit:cover;object-position:top"><div class="cap">${label}</div></div>`).join('')}</div>`, { width: 1400, height: 1020 });

  // ── HTML gallery index + manifest ─────────────────────────────────────────
  const groups = [...new Set(captures.map((c) => c.group))];
  const groupOrder = (g) => {
    const m = /^(\d+)/.exec(g); return m ? Number(m[1]) : 999;
  };
  groups.sort((a, b) => groupOrder(a) - groupOrder(b) || a.localeCompare(b));
  const sections = groups.map((group) => {
    const items = captures.filter((c) => c.group === group);
    return `<section id="g-${group.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}"><h2>${group}</h2><div class="cards">${items.map((c) => `<figure class="card"><a href="${escapeHtmlAttr(c.file)}"><img loading="lazy" src="${escapeHtmlAttr(c.file)}" alt="${escapeHtmlAttr(c.description || c.name)}"></a><figcaption><strong>${escapeHtmlText(c.name)}</strong><span>${escapeHtmlText(c.description)}</span><small>${c.width ? `${c.width}×${c.height}` : 'comparison sheet'}${c.requirements?.length ? ` · ${escapeHtmlText(c.requirements.join(' · '))}` : ''}</small></figcaption></figure>`).join('')}</div></section>`;
  }).join('\n');
  const gallery = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OpenHybrid 0.42 Phase B.1 — production visual evidence</title>
<style>
body{margin:0;background:#101412;color:#eef5f2;font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:24px}
h1{font-size:24px;margin:0 0 4px}p.lede{color:#9ab0a8;max-width:95ch}nav{display:flex;flex-wrap:wrap;gap:6px;margin:16px 0 26px}nav a{color:#bcd1c9;border:1px solid #26332d;border-radius:999px;padding:5px 10px;text-decoration:none;font-size:12px}
section{margin:0 0 34px}h2{font-size:17px;border-bottom:1px solid #26332d;padding-bottom:6px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px}
.card{margin:0;background:#0a100e;border:1px solid #26332d;border-radius:12px;overflow:hidden}.card img{display:block;width:100%;height:auto}.card figcaption{padding:9px 10px;display:grid;gap:3px}.card strong{font-size:12px;color:#dcebe5}.card span{font-size:12px;color:#a6bbb3}.card small{font-size:10px;color:#7f978f}
</style></head><body>
<h1>OpenHybrid 0.42 Phase B.1 — production visual evidence</h1>
<p class="lede">Synthetic data only. Real shipped production renders behind the reversible New Athlete Dashboard. R0 external reference archive remains missing/HTTP 401; saved reference/A.3.1 preview-31 sheet evidence is shown only as available directional comparison, never claimed as parity.</p>
<nav>${groups.map((g) => `<a href="#g-${g.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}">${escapeHtmlText(g)}</a>`).join('')}</nav>
${sections}
</body></html>`;
  await writeFile(path.join(OUT, 'index.html'), gallery);
  await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify({
    generatedBy: 'scripts/athlete-dashboard-042-production-capture.mjs',
    syntheticDataOnly: true,
    referenceStatus: 'R0 archive missing / live URL HTTP 401; saved reference from preview-31 used directionally only; no parity claim',
    captures,
    accents: accentFiles,
  }, null, 2));
  console.log(`captured ${captures.length} indexed entries + gallery + manifest`);
} finally {
  await browser.close();
  server.close();
}

function escapeHtmlText(v) { return String(v == null ? '' : v).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }
function escapeHtmlAttr(v) { return escapeHtmlText(v).replace(/"/g, '&quot;'); }
