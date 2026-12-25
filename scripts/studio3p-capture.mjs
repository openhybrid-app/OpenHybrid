// @ts-check
// =============================================================================
// STUDIO 3.0 — Phase B (OpenHybrid Performance, B+) evidence capture
//
//   node scripts/studio3p-capture.mjs [--skip-baseline] [--skip-embeds] [--skip-sheets]
//
// Produces Phase B evidence under docs/design/studio-3.0/phase-b/ without
// modifying production files or Phase A evidence:
//   • 0.39.0 baseline at the two new viewports (320x568, 430x932) + high-res mobile
//   • Concept B core comparisons at 9 viewports / 2 themes
//   • B+ Teal and B+ Blue core, high-res mobile, extended screens and state sets
//   • Dense contact sheets, per-screen high-resolution mobile comparison sheets
//   • JSON manifests and a workbench capture
//
// Fictional synthetic data only. Local assets only. No network uploads.
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import { enterCockpit } from './cockpit-entry.mjs';
import {
  buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE,
} from './lib/synthetic-athlete.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs/design/studio-3.0');
const PB = path.join(DOCS, 'phase-b');
const PB_SHOTS = path.join(PB, 'screenshots');
const PB_SHEETS = path.join(PB, 'contact-sheets');
const PB_EVIDENCE = path.join(PB, 'evidence');
const GENERATED = '2026-12-24';

const VIEWPORTS = [
  { id: '320x568', width: 320, height: 568, kind: 'phone' },
  { id: '360x800', width: 360, height: 800, kind: 'phone' },
  { id: '390x844', width: 390, height: 844, kind: 'phone' },
  { id: '412x915', width: 412, height: 915, kind: 'phone' },
  { id: '430x932', width: 430, height: 932, kind: 'phone' },
  { id: '768x1024', width: 768, height: 1024, kind: 'tablet' },
  { id: '1024x768', width: 1024, height: 768, kind: 'tablet' },
  { id: '1440x900', width: 1440, height: 900, kind: 'desktop' },
  { id: '1920x1080', width: 1920, height: 1080, kind: 'desktop' },
];
const LEGACY_BASELINE_VPS = new Set(['360x800', '390x844', '412x915', '768x1024', '1024x768', '1440x900', '1920x1080']);
const NEW_BASELINE_VPS = ['320x568', '430x932'];
const SCREENS = [
  { id: 'home', label: 'Home' },
  { id: 'train', label: 'Train' },
  { id: 'active', label: 'Active workout' },
  { id: 'progress', label: 'Progress' },
  { id: 'plans', label: 'Plans' },
];
const EXTENDED = [
  { id: 'history', label: 'Activity History', group: 'Activity & training' },
  { id: 'strength-detail', label: 'Strength detail', group: 'Activity & training' },
  { id: 'running-detail', label: 'Running detail', group: 'Activity & training' },
  { id: 'library', label: 'Exercise Library', group: 'Activity & training' },
  { id: 'exercise-detail', label: 'Exercise detail', group: 'Activity & training' },
  { id: 'finish', label: 'Workout completion & review', group: 'Activity & training' },
  { id: 'run-live', label: 'Active GPS run', group: 'Activity & training' },
  { id: 'share', label: 'Share Studio', group: 'Activity & training' },
  { id: 'program-editor', label: 'Program editor', group: 'Activity & training' },
  { id: 'recovery', label: 'Recovery dashboard', group: 'Recovery & check-in' },
  { id: 'recovery-metric', label: 'Recovery metric detail', group: 'Recovery & check-in' },
  { id: 'checkin', label: 'Daily check-in', group: 'Recovery & check-in' },
  { id: 'settings', label: 'Settings', group: 'Settings & data' },
  { id: 'profile', label: 'Profile editor', group: 'Settings & data' },
  { id: 'connected', label: 'Connected apps', group: 'Settings & data' },
  { id: 'backup', label: 'Backup & restore', group: 'Settings & data' },
  { id: 'onboarding', label: 'Onboarding & restore entry', group: 'Entry & system' },
  { id: 'components', label: 'Component kit', group: 'Entry & system' },
];
const THEMES = ['dark', 'light'];
const ACCENTS = [
  { id: 'performance-teal', short: 'teal', label: 'B+ Teal' },
  { id: 'performance-blue', short: 'blue', label: 'B+ Blue' },
];
const HOME_STATES = [
  { key: 'populated', label: 'Populated athlete' },
  { key: 'empty', label: 'Empty athlete' },
  { key: 'rest', label: 'Rest day' },
  { key: 'deload', label: 'Deload week' },
  { key: 'missed', label: 'Missed session' },
  { key: 'returning', label: 'Returning after break' },
];
const ACTIVE_SCENARIOS = [
  { key: 'normal', label: 'Normal' },
  { key: 'long', label: 'Long · 8 exercises' },
  { key: 'superset', label: 'Superset + partner rest' },
  { key: 'unilateral', label: 'Unilateral' },
  { key: 'bodyweight', label: 'Bodyweight + warm-up' },
  { key: 'rpe', label: 'RPE / optional effort' },
  { key: 'paused', label: 'Paused' },
  { key: 'completed', label: 'All sets completed' },
  { key: 'edited', label: 'Edited + skipped set' },
  { key: 'focus', label: 'Focus mode' },
];
const EMPTY_SCREENS = [
  { id: 'home', label: 'Home' },
  { id: 'progress', label: 'Progress' },
  { id: 'history', label: 'Activity History' },
  { id: 'recovery', label: 'Recovery' },
  { id: 'recovery-metric', label: 'Recovery metric' },
  { id: 'plans', label: 'Plans' },
];
const args = new Set(process.argv.slice(2));
const skipBaseline = args.has('--skip-baseline');
const skipEmbeds = args.has('--skip-embeds');
const skipSheets = args.has('--skip-sheets');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe path');
    const ext = path.extname(file).toLowerCase();
    if (ext === '.png') {
      const info = await stat(file);
      if (info.size > 60 * 1024 * 1024) throw new Error('file too large');
    }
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

const failures = [];
const warnings = [];
const manifests = {
  baseline: [], baselineHires: [], conceptB: [], conceptBHires: [],
  teal: { core: [], hires: [], extended: [], extendedDesktop: [], states: [] },
  blue: { core: [], hires: [], extended: [], extendedDesktop: [], states: [] },
  sheets: [], workbench: [],
};
const relDocs = (abs) => path.relative(DOCS, abs).split(path.sep).join('/');

function legacyBaselinePath(theme, screen, vp) {
  return path.join(DOCS, 'screenshots/baseline', theme, `${screen}-${vp}.png`);
}
function pbBaselinePath(theme, screen, vp) {
  return path.join(PB_SHOTS, 'baseline', theme, `${screen}-${vp}.png`);
}
function baselineComparisonFile(theme, screen, vp) {
  if (LEGACY_BASELINE_VPS.has(vp)) return legacyBaselinePath(theme, screen, vp);
  return pbBaselinePath(theme, screen, vp);
}
function conceptBPath(theme, screen, vp) { return path.join(PB_SHOTS, 'concept-b', theme, `${screen}-${vp}.png`); }
function hiresPath(kind, theme, screen) {
  const folder = kind === 'baseline' ? 'baseline-hires' : kind === 'b' ? 'concept-b-hires' : `${kind}/hires`;
  return path.join(PB_SHOTS, folder, theme, `${screen}-390x844.png`);
}
function corePath(accent, theme, screen, vp) { return path.join(PB_SHOTS, accent, theme, `${screen}-${vp}.png`); }
function extendedPath(accent, theme, screen) { return path.join(PB_SHOTS, accent, 'extended', theme, `${screen}-390x844.png`); }
function extendedDesktopPath(accent, screen) { return path.join(PB_SHOTS, accent, 'extended-desktop', `${screen}-1440x900.png`); }
function statePath(accent, theme, screen, state) { return path.join(PB_SHOTS, 'states', accent, theme, `${screen}-${state}-390x844.png`); }

async function exists(file) { try { await stat(file); return true; } catch { return false; } }

// ── 1. Baseline 0.39.0 (new viewports + high-res mobile) ────────────────────
async function dismissCelebrations(page) {
  for (let index = 0; index < 5; index += 1) {
    const overlay = page.locator('.celebration-overlay').first();
    if (!(await overlay.count())) break;
    await overlay.click({ timeout: 1000 }).catch(() => {});
    await page.waitForTimeout(70);
  }
}
async function bootBaseline(theme, viewport, dsf) {
  const context = await createBrowserContext(browser, {
    viewport: { width: viewport.width, height: viewport.height },
    colorScheme: theme, timezoneId: SYNTHETIC_TIMEZONE,
    reducedMotion: 'reduce', deviceScaleFactor: dsf,
  });
  const state = buildSyntheticAthleteState({ theme });
  await context.addInitScript(([key, value]) => {
    try { localStorage.setItem(key, value); } catch { /* noop */ }
  }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error?.message || String(error)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  return { context, page, errors };
}
async function clickVisible(page, selector, timeout = 15000) {
  const target = page.locator(selector).filter({ visible: true }).first();
  await target.waitFor({ state: 'visible', timeout });
  await target.click();
}
async function openBaselineScreen(page, screen) {
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 30000 });
  await page.waitForSelector('#homeTodayCardArticle', { timeout: 15000 }).catch(() => {});
  await dismissCelebrations(page);
  if (screen === 'home') return;
  if (screen === 'train') {
    await clickVisible(page, '.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .tl-today', { timeout: 15000 });
    await page.waitForTimeout(280);
    return;
  }
  if (screen === 'active') {
    await enterCockpit(page, { day: 'mon' });
    await page.waitForTimeout(350);
    const start = page.locator('#startWorkoutBtn');
    if (await start.count()) await start.first().click();
    await page.waitForSelector('#view-workout.cockpit-session-active', { timeout: 10000 }).catch(() => {});
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(650);
    return;
  }
  if (screen === 'progress') {
    await clickVisible(page, '.nav-item[data-target="analytics"]');
    await page.waitForSelector('#view-analytics.active', { timeout: 15000 });
    await page.waitForTimeout(650);
    return;
  }
  if (screen === 'plans') {
    await clickVisible(page, '.nav-item[data-target="program"]');
    await page.waitForSelector('#view-program.active', { timeout: 15000 });
    await page.waitForTimeout(480);
  }
}
async function captureBaselineShot(theme, viewport, screen, out, dsf, entryKind) {
  const { context, page, errors } = await bootBaseline(theme, viewport, dsf);
  try {
    await openBaselineScreen(page, screen);
    const metrics = await page.evaluate(() => ({
      overflowPx: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      docHeight: document.documentElement.scrollHeight,
    }));
    await mkdir(path.dirname(out), { recursive: true });
    await page.screenshot({ path: out });
    const entry = {
      file: relDocs(out), product: 'OpenHybrid 0.39.0 baseline', screen, theme, viewport: viewport.id,
      width: viewport.width, height: viewport.height, deviceScaleFactor: dsf,
      overflowPx: metrics.overflowPx, pageErrors: errors,
    };
    if (entryKind === 'hires') manifests.baselineHires.push(entry); else manifests.baseline.push(entry);
    if (metrics.overflowPx > 1) warnings.push(`baseline ${theme} ${viewport.id} ${screen}: horizontal overflow ${metrics.overflowPx}px (0.39.0 reference only)`);
    if (errors.length) failures.push(`baseline ${theme} ${viewport.id} ${screen}: page errors ${errors.join('; ')}`);
    console.log(`  baseline ${theme} ${viewport.id} ${screen}${dsf > 1 ? ' @2x' : ''}`);
  } catch (error) {
    failures.push(`baseline ${theme} ${viewport.id} ${screen}: ${error instanceof Error ? error.message : String(error)}`);
    console.error(`  ! baseline ${theme} ${viewport.id} ${screen} failed`);
  } finally {
    await context.close();
  }
}
async function captureBaseline() {
  console.log('— Capturing 0.39.0 baseline additions —');
  for (const theme of THEMES) {
    for (const vpId of NEW_BASELINE_VPS) {
      const viewport = VIEWPORTS.find((v) => v.id === vpId);
      for (const screen of SCREENS) {
        await captureBaselineShot(theme, viewport, screen.id, pbBaselinePath(theme, screen.id, vpId), 1, 'standard');
      }
    }
  }
  for (const theme of THEMES) {
    const viewport = VIEWPORTS.find((v) => v.id === '390x844');
    for (const screen of SCREENS) {
      await captureBaselineShot(theme, viewport, screen.id, hiresPath('baseline', theme, screen.id), 2, 'hires');
    }
  }
}

// ── 2. Embedded prototype captures ───────────────────────────────────────────
const embedPage = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
const hiresPage = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
embedPage.setDefaultTimeout(15000); hiresPage.setDefaultTimeout(15000);
let pageErrors = [];
embedPage.on('pageerror', (error) => pageErrors.push(error?.message || String(error)));
hiresPage.on('pageerror', (error) => pageErrors.push(error?.message || String(error)));

async function captureEmbed(params, out, entryExtra, useHires) {
  const page = useHires ? hiresPage : embedPage;
  const vp = VIEWPORTS.find((v) => v.id === (params.vp || '390x844'));
  if (!useHires) await page.setViewportSize({ width: vp.width, height: vp.height });
  pageErrors = [];
  const q = new URLSearchParams({ embed: '1', freeze: '1', concept: 'performance-teal', screen: 'home', theme: 'dark', vp: vp.id, athlete: 'populated', scenario: 'normal', ...params });
  await page.goto(`${BASE}/prototype/studio3/index.html?${q.toString()}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__studio3Ready === true, null, { timeout: 12000 });
  await page.waitForTimeout(25);
  const metrics = await page.evaluate(() => {
    const pf = document.querySelector('.pf-app');
    const root = pf || document.querySelector('.s3-app');
    const sc = document.querySelector('.pf-scroll') || document.querySelector('.s3-app > .b-scroll') || root?.querySelector('.b-scroll');
    return {
      overflowX: sc ? Math.max(0, sc.scrollWidth - sc.clientWidth) : -1,
      docOverflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      h1: root ? root.querySelectorAll('h1').length : 0,
      accent: pf ? pf.getAttribute('data-accent') : null,
      theme: pf ? pf.getAttribute('data-theme') : null,
      s3: !!document.querySelector('.s3-app'),
    };
  });
  await mkdir(path.dirname(out), { recursive: true });
  await page.screenshot({ path: out });
  const entry = {
    file: relDocs(out), accent: params.concept === 'performance-blue' ? 'blue' : (params.concept === 'performance-teal' ? 'teal' : (params.concept || '')),
    concept: params.concept || 'performance-teal', screen: params.screen || 'home', theme: params.theme || 'dark',
    viewport: vp.id, width: vp.width, height: vp.height, deviceScaleFactor: useHires ? 2 : 1,
    athlete: params.athlete || 'populated', scenario: params.scenario || 'normal',
    overflowX: metrics.overflowX, docOverflow: metrics.docOverflow, h1: metrics.h1,
    renderedAccent: metrics.accent, renderedTheme: metrics.theme,
    pageErrors: pageErrors.slice(),
    ...(entryExtra || {}),
  };
  const tag = `${entry.concept} ${entry.theme} ${entry.viewport} ${entry.screen}${params.athlete && params.athlete !== 'populated' ? ' ' + params.athlete : ''}${params.scenario && params.scenario !== 'normal' ? ' ' + params.scenario : ''}${useHires ? ' @2x' : ''}`;
  if (metrics.overflowX > 1 || metrics.docOverflow > 1) failures.push(`${tag}: overflowX ${metrics.overflowX}, docOverflow ${metrics.docOverflow}`);
  if (pageErrors.length) failures.push(`${tag}: page errors ${pageErrors.join('; ')}`);
  if (metrics.h1 !== 1) failures.push(`${tag}: expected exactly one h1, found ${metrics.h1}`);
  console.log(`  ${tag}`);
  return entry;
}

async function captureEmbeds() {
  console.log('— Capturing Concept B + B+ Teal / Blue —');
  // Concept B core at 9 viewports × 2 themes
  for (const theme of THEMES) {
    for (const vp of VIEWPORTS) {
      for (const screen of SCREENS) {
        const entry = await captureEmbed({ concept: 'b', screen: screen.id, theme, vp: vp.id }, conceptBPath(theme, screen.id, vp.id));
        manifests.conceptB.push(entry);
      }
    }
  }
  for (const theme of THEMES) {
    for (const screen of SCREENS) {
      manifests.conceptBHires.push(await captureEmbed({ concept: 'b', screen: screen.id, theme, vp: '390x844' }, hiresPath('b', theme, screen.id), {}, true));
    }
  }
  for (const accent of ACCENTS) {
    for (const theme of THEMES) {
      for (const vp of VIEWPORTS) {
        for (const screen of SCREENS) {
          const entry = await captureEmbed({ concept: accent.id, screen: screen.id, theme, vp: vp.id }, corePath(accent.short, theme, screen.id, vp.id));
          manifests[accent.short].core.push(entry);
        }
      }
    }
    for (const theme of THEMES) {
      for (const screen of SCREENS) {
        manifests[accent.short].hires.push(await captureEmbed({ concept: accent.id, screen: screen.id, theme, vp: '390x844' }, hiresPath(accent.short, theme, screen.id), {}, true));
      }
    }
    for (const theme of THEMES) {
      for (const ex of EXTENDED) {
        manifests[accent.short].extended.push(await captureEmbed({ concept: accent.id, screen: ex.id, theme, vp: '390x844' }, extendedPath(accent.short, theme, ex.id), { group: ex.group }));
      }
    }
    for (const ex of EXTENDED) {
      manifests[accent.short].extendedDesktop.push(await captureEmbed({ concept: accent.id, screen: ex.id, theme: 'dark', vp: '1440x900' }, extendedDesktopPath(accent.short, ex.id), { group: ex.group }));
    }
    // States: home states, active scenarios, empty screens (both themes)
    for (const theme of THEMES) {
      for (const state of HOME_STATES) {
        if (state.key === 'populated') continue;
        manifests[accent.short].states.push(await captureEmbed(
          { concept: accent.id, screen: 'home', theme, vp: '390x844', athlete: state.key },
          statePath(accent.short, theme, 'home', state.key), { state: state.key, stateLabel: state.label },
        ));
      }
      for (const sc of ACTIVE_SCENARIOS) {
        manifests[accent.short].states.push(await captureEmbed(
          { concept: accent.id, screen: 'active', theme, vp: '390x844', scenario: sc.key },
          statePath(accent.short, theme, 'active', sc.key), { state: sc.key, stateLabel: sc.label },
        ));
      }
      for (const empty of EMPTY_SCREENS) {
        if (empty.id === 'home') continue;
        manifests[accent.short].states.push(await captureEmbed(
          { concept: accent.id, screen: empty.id, theme, vp: '390x844', athlete: 'empty' },
          statePath(accent.short, theme, empty.id, 'empty'), { state: 'empty', stateLabel: 'Empty athlete' },
        ));
      }
    }
  }
}

async function captureWorkbench() {
  console.log('— Capturing B+ workbench —');
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  page.setDefaultTimeout(12000);
  try {
    await page.goto(`${BASE}/prototype/studio3/index.html#concept=performance-teal&screen=active&theme=dark&vp=390x844&athlete=populated&scenario=unilateral`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__studio3Ready === true);
    await page.waitForTimeout(250);
    await page.locator('#extraScreenSelect').selectOption('recovery');
    await page.waitForTimeout(180);
    const out1 = path.join(PB_SHOTS, 'workbench', 'workbench-teal-recovery-1440x900.png');
    await mkdir(path.dirname(out1), { recursive: true });
    await page.screenshot({ path: out1 });
    manifests.workbench.push({ file: relDocs(out1), label: 'Preview workbench with B+ Teal selected and extended screen control', width: 1440, height: 900, pageErrors: [] });
    await page.locator('[data-concept-opt="performance-blue"]').click();
    await page.locator('[data-screen-opt="active"]').click();
    await page.locator('#sessionScenarioSelect').selectOption('superset');
    await page.waitForTimeout(180);
    const out2 = path.join(PB_SHOTS, 'workbench', 'workbench-blue-active-superset-1440x900.png');
    await page.screenshot({ path: out2 });
    manifests.workbench.push({ file: relDocs(out2), label: 'Preview workbench with B+ Blue, Active workout and superset scenario', width: 1440, height: 900, pageErrors: [] });
    console.log('  workbench captures');
  } catch (error) {
    failures.push(`workbench capture: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await page.close();
  }
}

// ── 3. Contact sheets ────────────────────────────────────────────────────────
const baseCss = `
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #0b0f0e; color: #eef4f1; font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
    .sheet { padding: 24px 24px 28px; }
    header { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; padding-bottom: 12px; border-bottom: 1px solid rgba(238,244,241,.15); margin-bottom: 14px; }
    .kicker { margin: 0 0 4px; font-size: 10px; font-weight: 750; letter-spacing: .14em; text-transform: uppercase; color: #43d8b5; }
    h1 { margin: 0; font-size: 22px; line-height: 1.1; letter-spacing: -.028em; font-weight: 760; }
    .sub { margin: 4px 0 0; font-size: 11px; color: #94a69f; }
    .meta { text-align: right; font-size: 10px; line-height: 1.55; color: #94a69f; white-space: nowrap; }
    .meta strong { display: block; color: #eef4f1; font-size: 11px; }
    .cols { display: grid; gap: 10px; margin-bottom: 8px; }
    .colhead { display: flex; align-items: center; gap: 5px; padding: 4px 7px; border-radius: 7px; background: #121a17; border: 1px solid rgba(238,244,241,.1); font-size: 10px; font-weight: 700; color: #d7e2dd; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: #8d9992; }
    .dot--base { background: #a0a69f; }
    .dot--b { background: #4da3ff; }
    .dot--teal { background: #43d8b5; }
    .dot--blue { background: #4da3ff; }
    .row { margin-top: 10px; }
    .rowlabel { display: flex; align-items: baseline; gap: 8px; margin: 0 0 5px 1px; }
    .rowlabel span { font-size: 12px; font-weight: 720; }
    .rowlabel small { font-size: 10px; color: #879991; }
    .cells { display: grid; gap: 10px; align-items: start; }
    .cell { margin: 0; min-width: 0; }
    .cell img { display: block; width: 100%; height: auto; border-radius: 8px; border: 1px solid rgba(238,244,241,.13); background: #0c100f; }
    .cell figcaption { margin-top: 4px; font-size: 9px; font-weight: 600; color: #8fa19a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .grid { display: grid; gap: 9px 10px; align-items: start; }
    .tile { margin: 0; min-width: 0; }
    .tile .cap { display: flex; align-items: baseline; gap: 5px; margin: 0 0 4px; }
    .tile .cap strong { font-size: 10.5px; font-weight: 700; color: #dfe9e5; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tile .cap span { font-size: 9px; color: #84968f; white-space: nowrap; }
    .tile img { display: block; width: 100%; height: auto; border-radius: 7px; border: 1px solid rgba(238,244,241,.11); background: #0c100f; }
    .note { margin: 12px 0 0; font-size: 9.5px; color: #7f938b; }
`;
function sheetHtml({ title, subtitle, body, width }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${baseCss}.sheet{width:${width}px;}</style></head><body><div class="sheet">
    <header><div><p class="kicker">OpenHybrid · Studio 3.0 Phase B · OpenHybrid Performance (B+)</p><h1>${title}</h1><p class="sub">${subtitle}</p></div>
      <div class="meta"><strong>Synthetic athlete · local assets</strong>0.39.0 baseline · Concept B · B+ Teal · B+ Blue<br>Captured ${GENERATED}</div></header>
    ${body}
    <p class="note">All data is fictional and synthetic. Baseline captures are for visual comparison only; production 0.39.0 is unmodified.</p>
  </div></body></html>`;
}

async function renderSheet(name, html, width) {
  await mkdir(PB_SHEETS, { recursive: true });
  const htmlPath = path.join(PB_SHEETS, `${name}.html`);
  const imgPath = path.join(PB_SHEETS, `${name}.jpg`);
  await writeFile(htmlPath, html);
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  try {
    await page.route('**/*', (route) => {
      const u = new URL(route.request().url());
      if (u.hostname === '127.0.0.1' || u.protocol === 'data:' || u.protocol === 'blob:') return route.continue();
      return route.abort();
    });
    await page.goto(`${BASE}/docs/design/studio-3.0/phase-b/contact-sheets/${name}.html`, { waitUntil: 'load' });
    await page.evaluate(() => Promise.all([...document.images].map((img) => (img.complete ? Promise.resolve() : new Promise((resolve) => { img.onload = resolve; img.onerror = resolve; })))));
    await page.waitForTimeout(60);
    const dims = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
    await page.screenshot({ path: imgPath, fullPage: true, type: 'jpeg', quality: 82 });
    const size = (await stat(imgPath)).size;
    manifests.sheets.push({ file: relDocs(imgPath), html: relDocs(htmlPath), name, width: dims.w, height: dims.h, bytes: size });
    console.log(`  sheet ${name}.jpg (${dims.w}×${dims.h}, ${Math.round(size / 1024)} KB)`);
  } finally {
    await page.close();
  }
}

const sheetRel = (abs) => {
  const rel = relDocs(abs);
  return rel.startsWith('phase-b/') ? `../${rel.slice('phase-b/'.length)}` : `../../${rel}`;
};
function imgTag(src, alt, cap) {
  return `<figure class="cell"><img src="${src}" alt="${alt}">${cap ? `<figcaption>${cap}</figcaption>` : ''}</figure>`;
}
function tileImg(src, label, sub) {
  return `<figure class="tile"><figcaption class="cap"><strong>${label}</strong>${sub ? `<span>${sub}</span>` : ''}</figcaption><img src="${src}" alt="${label}"></figure>`;
}

async function buildSheets() {
  console.log('— Building Phase B contact sheets —');
  const columns = [
    { id: 'base', label: '0.39.0 Baseline' },
    { id: 'b', label: 'Concept B (Phase A)' },
    { id: 'teal', label: 'B+ Teal' },
    { id: 'blue', label: 'B+ Blue' },
  ];
  // C1: viewport/theme comparison sheets (5 screens × 4 concepts)
  for (const theme of THEMES) {
    for (const vp of VIEWPORTS) {
      const width = vp.kind === 'phone' ? 1240 : 1560;
      const cols = columns.map((c) => `<div class="colhead"><span class="dot dot--${c.id}"></span>${c.label}</div>`).join('');
      const rows = SCREENS.map((sc) => {
        const cells = columns.map((c) => {
          const src = c.id === 'base' ? sheetRel(baselineComparisonFile(theme, sc.id, vp.id))
            : c.id === 'b' ? sheetRel(conceptBPath(theme, sc.id, vp.id))
              : sheetRel(corePath(c.id, theme, sc.id, vp.id));
          return imgTag(src, `${sc.label} — ${c.label} — ${theme} — ${vp.id}`);
        }).join('');
        return `<section class="row"><div class="rowlabel"><span>${sc.label}</span><small>${theme === 'dark' ? 'Studio dark' : 'Light'} · ${vp.width} × ${vp.height}${vp.kind === 'phone' ? ' · Mobile' : vp.kind === 'tablet' ? ' · Tablet' : ' · Desktop'}</small></div><div class="cells" style="grid-template-columns:repeat(4,minmax(0,1fr))">${cells}</div></section>`;
      }).join('');
      const html = sheetHtml({
        title: `Before / after comparison — ${theme === 'dark' ? 'Dark' : 'Light'} · ${vp.width} × ${vp.height}`,
        subtitle: `${vp.kind === 'phone' ? 'Mobile' : vp.kind === 'tablet' ? 'Tablet' : 'Desktop'} · Home, Train, Active workout, Progress and Plans · same synthetic athlete`,
        body: `<div class="cols" style="grid-template-columns:repeat(4,minmax(0,1fr))">${cols}</div>${rows}`,
        width,
      });
      await renderSheet(`compare-${theme}-${vp.id}`, html, width);
    }
  }
  // C2: high-resolution mobile comparison sheet per major screen
  for (const screen of SCREENS) {
    for (const theme of THEMES) {
      const width = 1700;
      const cols = columns.map((c) => `<div class="colhead"><span class="dot dot--${c.id}"></span>${c.label}</div>`).join('');
      const cells = columns.map((c) => {
        const src = c.id === 'base' ? sheetRel(hiresPath('baseline', theme, screen.id))
          : c.id === 'b' ? sheetRel(hiresPath('b', theme, screen.id))
            : sheetRel(hiresPath(c.id, theme, screen.id));
        return imgTag(src, `${screen.label} high-resolution mobile comparison — ${c.label} — ${theme} — 390 × 844 @2x`);
      }).join('');
      const html = sheetHtml({
        title: `Mobile high-resolution comparison — ${screen.label} · ${theme === 'dark' ? 'Dark' : 'Light'} · 390 × 844 @2x`,
        subtitle: 'Four concepts, identical synthetic athlete, full-resolution 780 × 1688 captures displayed at 390 CSS pixels',
        body: `<div class="cols" style="grid-template-columns:repeat(4,minmax(0,1fr))">${cols}</div><div class="cells" style="grid-template-columns:repeat(4,minmax(0,1fr))">${cells}</div>`,
        width,
      });
      await renderSheet(`mobile-${screen.id}-${theme}`, html, width);
    }
  }
  // C3: extended screens mobile sheets (18 screens × 2 themes) per accent
  for (const accent of ACCENTS) {
    for (const theme of THEMES) {
      const tiles = EXTENDED.map((ex) => tileImg(sheetRel(extendedPath(accent.short, theme, ex.id)), ex.label, ex.group)).join('');
      const html = sheetHtml({
        title: `Extended screens — ${accent.label} · ${theme === 'dark' ? 'Dark' : 'Light'} · 390 × 844`,
        subtitle: '18 extended screens: activity, logging completion, recovery, check-in, settings, data safety, onboarding and components',
        body: `<div class="grid" style="grid-template-columns:repeat(6,minmax(0,1fr))">${tiles}</div>`,
        width: 1700,
      });
      await renderSheet(`extended-${accent.short}-${theme}`, html, 1700);
    }
    const deskTiles = EXTENDED.map((ex) => tileImg(sheetRel(extendedDesktopPath(accent.short, ex.id)), ex.label, ex.group)).join('');
    await renderSheet(`extended-desktop-${accent.short}`, sheetHtml({
      title: `Extended screens — ${accent.label} · Desktop 1440 × 900`,
      subtitle: 'Desktop/tablet expanded shell and multi-column layouts across the extended screens',
      body: `<div class="grid" style="grid-template-columns:repeat(6,minmax(0,1fr))">${deskTiles}</div>`,
      width: 1700,
    }), 1700);
  }
  // C4: states sheets
  for (const accent of ACCENTS) {
    // home states: rows dark/light × columns 6
    const homeRows = THEMES.map((theme) => {
      const tiles = HOME_STATES.map((state) => {
        const src = state.key === 'populated' ? corePath(accent.short, theme, 'home', '390x844') : statePath(accent.short, theme, 'home', state.key);
        return tileImg(sheetRel(src), state.label, theme === 'dark' ? 'Dark' : 'Light');
      }).join('');
      return `<section class="row"><div class="rowlabel"><span>Home states — ${theme === 'dark' ? 'Dark' : 'Light'}</span><small>Populated, empty, rest, deload, missed and returning athlete states</small></div><div class="grid" style="grid-template-columns:repeat(6,minmax(0,1fr))">${tiles}</div></section>`;
    }).join('');
    await renderSheet(`states-home-${accent.short}`, sheetHtml({
      title: `Home state coverage — ${accent.label} · 390 × 844`,
      subtitle: 'State-aware Home: populated, empty, rest day, deload week, missed session and returning after a break',
      body: homeRows,
      width: 1700,
    }), 1700);
    for (const theme of THEMES) {
      const tiles = ACTIVE_SCENARIOS.map((sc) => {
        const src = sc.key === 'normal' ? corePath(accent.short, theme, 'active', '390x844') : statePath(accent.short, theme, 'active', sc.key);
        return tileImg(sheetRel(src), sc.label, theme === 'dark' ? 'Dark' : 'Light');
      }).join('');
      await renderSheet(`states-active-${accent.short}-${theme}`, sheetHtml({
        title: `Active workout scenarios — ${accent.label} · ${theme === 'dark' ? 'Dark' : 'Light'} · 390 × 844`,
        subtitle: 'Highest-priority logger: normal, long, superset, unilateral, bodyweight, RPE, paused, completed, edited and focus mode',
        body: `<div class="grid" style="grid-template-columns:repeat(5,minmax(0,1fr))">${tiles}</div>`,
        width: 1700,
      }), 1700);
      const emptyTiles = EMPTY_SCREENS.map((sc) => {
        const src = sc.id === 'home' ? statePath(accent.short, theme, 'home', 'empty') : statePath(accent.short, theme, sc.id, 'empty');
        return tileImg(sheetRel(src), sc.label, 'Empty athlete');
      }).join('');
      await renderSheet(`states-empty-${accent.short}-${theme}`, sheetHtml({
        title: `Honest empty states — ${accent.label} · ${theme === 'dark' ? 'Dark' : 'Light'} · 390 × 844`,
        subtitle: 'New athlete with no data: no invented readings, scores or training history',
        body: `<div class="grid" style="grid-template-columns:repeat(6,minmax(0,1fr))">${emptyTiles}</div>`,
        width: 1700,
      }), 1700);
    }
  }
  const sheetFiles = manifests.sheets.map((s) => ({ name: s.name, file: s.file, width: s.width, height: s.height, bytes: s.bytes }));
  await writeFile(path.join(PB_SHEETS, 'manifest.json'), JSON.stringify({
    generatedAt: GENERATED,
    label: 'Studio 3.0 Phase B contact sheets (OpenHybrid Performance B+)',
    order: ['0.39.0 Baseline', 'Concept B (Phase A)', 'B+ Teal', 'B+ Blue'],
    sheets: sheetFiles,
  }, null, 2) + '\n');
}

// ── 4. Run ───────────────────────────────────────────────────────────────────
try {
  for (const dir of [PB_SHOTS, PB_SHEETS, PB_EVIDENCE]) await mkdir(dir, { recursive: true });
  if (!skipBaseline) await captureBaseline();
  else {
    // Load prior manifests if baseline skipped during iterative sheet-only runs is not supported:
    // keep run explicit by requiring a full pass for manifest accuracy.
  }
  if (!skipEmbeds) await captureEmbeds();
  if (!skipSheets) {
    await captureWorkbench();
    await buildSheets();
  }
  // Verify baseline legacy files exist for comparisons
  for (const theme of THEMES) for (const sc of SCREENS) for (const vp of VIEWPORTS) {
    if (!(await exists(baselineComparisonFile(theme, sc.id, vp.id)))) failures.push(`baseline comparison image missing: ${theme} ${sc.id} ${vp.id}`);
  }
  await writeFile(path.join(PB_EVIDENCE, 'manifest.json'), JSON.stringify({
    generatedAt: GENERATED,
    label: 'Studio 3.0 Phase B — OpenHybrid Performance (B+) evidence manifest',
    fixture: 'prototype/studio3/js/performance-data.js + prototype/studio3/js/data.js (fictional synthetic athlete) and 0.39.0 baseline fixture scripts/lib/synthetic-athlete.mjs',
    viewports: VIEWPORTS,
    themes: THEMES,
    coreScreens: SCREENS,
    extendedScreens: EXTENDED,
    homeStates: HOME_STATES,
    activeScenarios: ACTIVE_SCENARIOS,
    emptyScreens: EMPTY_SCREENS,
    baseline: manifests.baseline,
    baselineHires: manifests.baselineHires,
    conceptB: manifests.conceptB,
    conceptBHires: manifests.conceptBHires,
    performance: { teal: manifests.teal, blue: manifests.blue },
    workbench: manifests.workbench,
    sheets: manifests.sheets,
    warnings,
    failures,
  }, null, 2) + '\n');
  console.log(`Phase B capture complete. Failures: ${failures.length}; baseline warnings: ${warnings.length}`);
  for (const w of warnings.slice(0, 5)) console.log(`WARN ${w}`);
  for (const f of failures.slice(0, 40)) console.error(`FAIL ${f}`);
  if (failures.length) process.exitCode = 1;
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
