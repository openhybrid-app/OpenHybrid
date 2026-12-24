// @ts-check
// =============================================================================
// STUDIO 3.0 — Phase B verification (OpenHybrid Performance, B+)
//
//   node scripts/studio3p-verify.mjs
//
// Verifies the consolidated B+ prototype (Teal + Blue, dark + light):
// workbench integration, every interactive flow, responsive/layout checks at
// all required viewports, 44px targets, accessible names, 200% text reflow,
// colour-token contrast, keyboard/overlay/focus behaviour, Phase A preservation
// and Phase B visual evidence completeness. Local assets and synthetic data only.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveChromium } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs/design/studio-3.0');
const PB = path.join(DOCS, 'phase-b');
const VIEWPORTS = [
  { id: '320x568', width: 320, height: 568 },
  { id: '360x800', width: 360, height: 800 },
  { id: '390x844', width: 390, height: 844 },
  { id: '412x915', width: 412, height: 915 },
  { id: '430x932', width: 430, height: 932 },
  { id: '768x1024', width: 768, height: 1024 },
  { id: '1024x768', width: 1024, height: 768 },
  { id: '1440x900', width: 1440, height: 900 },
  { id: '1920x1080', width: 1920, height: 1080 },
];
const CORE = ['home', 'train', 'active', 'progress', 'plans'];
const EXT = [
  'history', 'strength-detail', 'running-detail', 'library', 'exercise-detail', 'finish', 'run-live', 'share', 'program-editor',
  'recovery', 'recovery-metric', 'checkin', 'settings', 'profile', 'connected', 'backup', 'onboarding', 'components',
];
const ALL_SCREENS = CORE.concat(EXT);
const ACCENTS = ['performance-teal', 'performance-blue'];
const THEMES = ['dark', 'light'];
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
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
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

let passed = 0;
const failures = [];
function check(condition, message) {
  if (condition) passed += 1;
  else failures.push(message);
}
async function section(name, fn) {
  const before = failures.length;
  const started = Date.now();
  try { await fn(); } catch (error) { failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`); }
  const added = failures.length - before;
  console.log(`${added ? 'FAIL' : 'PASS'}  ${name}${added ? ` (${added} issue${added === 1 ? '' : 's'})` : ''} · ${((Date.now() - started) / 1000).toFixed(1)}s`);
}

function parseColor(text) {
  const value = String(text || '').trim();
  const rgb = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const hex = value.replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(hex)) return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  if (/^[0-9a-f]{3}$/i.test(hex)) return hex.split('').map((c) => parseInt(c + c, 16));
  return null;
}
function luminance([r, g, b]) {
  const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a, b) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

try {
  // ── 1. Preview workbench Phase B integration ─────────────────────────────
  await section('preview workbench (B+ Teal / Blue, extra screens, athlete + session state controls, Phase A preserved)', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.goto(`${BASE}/prototype/studio3/index.html`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__studio3Ready === true);
      check(await page.locator('#extraScreenSelect').isDisabled(), 'workbench: extra screens disabled for Phase A concept');
      check(await page.locator('#performanceControls').isHidden(), 'workbench: Performance controls hidden for Phase A concept');
      await page.locator('[data-concept-opt="performance-teal"]').click(); await page.waitForTimeout(80);
      check(!(await page.locator('#extraScreenSelect').isDisabled()), 'workbench: extra screens enabled for B+');
      check(await page.locator('#performanceControls').isVisible(), 'workbench: Performance controls visible for B+');
      check(await page.locator('.pf-app').getAttribute('data-accent') === 'teal', 'workbench: Teal accent rendered');
      check((await page.locator('#stageTitle').innerText()).includes('Teal'), 'workbench: Teal stage title');
      await page.locator('[data-screen-opt="active"]').click(); await page.waitForTimeout(60);
      check(await page.locator('#sessionScenarioWrap').isVisible(), 'workbench: active workout scenario selector appears');
      await page.selectOption('#sessionScenarioSelect', 'unilateral'); await page.waitForTimeout(80);
      check(await page.locator('.pf-unilateral-grid').count() === 1, 'workbench: scenario control updates Active workout');
      await page.locator('#extraScreenSelect').selectOption('recovery'); await page.waitForTimeout(80);
      check(await page.evaluate(() => window.__studio3.state.screen) === 'recovery', 'workbench: extra screen can be selected');
      check(await page.locator('.pf-app').getAttribute('data-screen') === 'recovery', 'workbench: extra screen renders');
      await page.selectOption('#athleteStateSelect', 'empty'); await page.waitForTimeout(80);
      check((await page.locator('.pf-page').innerText()).includes('No recovery data yet'), 'workbench: athlete state control updates screen');
      await page.locator('[data-concept-opt="performance-blue"]').click(); await page.waitForTimeout(80);
      check(await page.locator('.pf-app').getAttribute('data-accent') === 'blue', 'workbench: Blue accent rendered');
      await page.locator('[data-theme-opt="light"]').click(); await page.waitForTimeout(80);
      check(await page.locator('.pf-app').getAttribute('data-theme') === 'light', 'workbench: theme control switches B+ theme');
      await page.locator('[data-concept-opt="a"]').click(); await page.waitForTimeout(80);
      check(await page.locator('.s3-concept-a').count() === 1 && await page.locator('.pf-app').count() === 0, 'workbench: Phase A concept still renders');
      check(await page.locator('#extraScreenSelect').isDisabled(), 'workbench: extra screens disable again for Phase A');
      await page.goto(`${BASE}/prototype/studio3/index.html?embed=1&concept=performance-blue&screen=program-editor&theme=light&vp=768x1024&athlete=deload&scenario=edited&freeze=1`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__studio3Ready === true);
      const s = await page.evaluate(() => window.__studio3.state);
      check(s.concept === 'performance-blue' && s.screen === 'program-editor' && s.theme === 'light' && s.vp === '768x1024' && s.athlete === 'deload' && s.scenario === 'edited', 'workbench: deep-link parameters parse for B+');
      check(await page.locator('.pf-app').getAttribute('data-accent') === 'blue', 'workbench: embedded Blue accent');
      check(errors.length === 0, `workbench: no page errors (${errors.join('; ')})`);
    } finally {
      await page.close();
    }
  });

  // ── 2. Interaction flows (all B+ screens + states + overlays) ────────────
  await section('B+ interactions (home, plans, progress, train, active logger scenarios, history, library, recovery, check-in, settings, profile, connected, backup, run, finish, share, onboarding, components, states, rail)', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(6000);
    const errors = []; page.on('pageerror', (e) => errors.push(e.message.split('\n')[0]));
    const go = async (params = {}) => {
      const merged = { embed: '1', concept: 'performance-teal', screen: 'home', theme: 'dark', vp: '1440x900', freeze: '1', ...params };
      const [vw, vh] = merged.vp.split('x').map(Number);
      await page.setViewportSize({ width: vw, height: vh });
      const p = new URLSearchParams(merged);
      await page.goto(`${BASE}/prototype/studio3/index.html?${p}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__studio3Ready === true);
      await page.waitForTimeout(30);
    };
    const text = async (sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim();
    const click = async (sel) => { await page.locator(sel).first().click(); await page.waitForTimeout(40); };
    const toastText = async () => page.locator('.pf-toast').count() ? (await page.locator('.pf-toast').last().innerText()) : '';

    // HOME
    await go({ screen: 'home' });
    check((await text('.pf-today h2')) === 'Upper Strength', 'home today card');
    await click('[data-pf-action="readiness-why"]');
    check(await page.locator('.pf-sheet').isVisible(), 'readiness why sheet opens');
    await page.keyboard.press('Escape'); await page.waitForTimeout(40);
    check(await page.locator('.pf-sheet').count() === 0, 'Escape closes sheet');
    check(await page.evaluate(() => document.activeElement?.dataset?.pfAction === 'readiness-why'), 'focus returns after sheet close');
    await click('[data-pf-action="preview-today"]');
    check((await text('.pf-sheet')).includes('Barbell Bench Press'), 'preview today lists exercises');
    await page.keyboard.press('Escape');
    await click('[data-pf-action="today-menu"]');
    check(await page.locator('.pf-menu').isVisible(), 'today menu opens');
    await page.locator('.pf-menu__item', { hasText: 'Reschedule session' }).click(); await page.waitForTimeout(50);
    check(await page.locator('.pf-sheet').isVisible(), 'reschedule sheet opens from menu');
    await click('[data-pf-action="choose-schedule"][data-schedule="friday"]');
    check((await toastText()).includes('Friday'), 'reschedule toast');
    await page.locator('[data-pf-nav="plans"]').first().click(); await page.waitForTimeout(60);
    check((await text('.pf-selected-day')).includes('Long Run'), 'rescheduled long run appears in plans selected day');
    await page.locator('.pf-month-grid [data-pf-action="select-day"]').count();
    await click('[data-pf-action="plan-view"][data-view="month"]');
    check(await page.locator('.pf-month-grid').isVisible(), 'plans month view');
    await click('[data-pf-action="select-day"][data-day="2026-12-03"]');
    check((await text('.pf-selected-day')).includes('Push + Easy Run'), 'select day updates detail');
    // switch 16-week program
    await click('[data-pf-action="program-switch"]');
    check(await page.locator('.pf-sheet').isVisible(), 'program switch sheet');
    await click('[data-pf-action="switch-program"][data-program="hybrid-16"]');
    check((await text('.pf-program-head')).includes('Autumn Hybrid Base'), '16-week program active');
    check((await text('.pf-phases')).includes('Race Prep'), 'custom phase Race Prep visible');
    check((await text('.pf-phases')).includes('Deload'), 'Deload phase visible');
    check(await page.locator('.pf-timeline-scroll.is-long').count() === 1, 'long timeline scrolls');
    // program menu discover
    await click('[data-pf-action="program-menu"]');
    await page.locator('.pf-menu__item', { hasText: 'Discover programs' }).click(); await page.waitForTimeout(60);
    check((await text('.pf-sheet')).includes('5K Strength Maintenance'), 'discover programs sheet');
    await page.keyboard.press('Escape');
    // preview day
    await click('[data-pf-action="select-day"][data-day="2026-12-05"]');
    if (await page.locator('[data-pf-action="preview-day"]').count()) {
      await click('[data-pf-action="preview-day"]');
      check(await page.locator('.pf-sheet').isVisible(), 'preview day sheet opens');
      check((await text('.pf-sheet__foot')).trim() === 'Close', 'preview day sheet footer clean');
      await page.keyboard.press('Escape');
    }
    // open editor from plans
    await click('[data-pf-action="open-program-editor"]');
    check(await page.locator('.pf-app').getAttribute('data-screen') === 'program-editor', 'editor opens');
    check(await page.locator('.pf-editor-phase').count() === 6, 'editor shows 6 phases');
    await click('[data-pf-action="editor-phase-add"]');
    check(await page.locator('.pf-editor-phase').count() === 7, 'add custom phase');
    check(await page.locator('.pf-editor-phase__fields input').last().inputValue() === 'Custom phase', 'custom phase named');
    await click('[data-pf-action="editor-tab"][data-tab="schedule"]');
    check(await page.locator('.pf-editor-day').count() === 7, 'schedule tab 7 days');
    await page.selectOption('select[data-pf-change="editor-schedule"][data-day="mon"]', 'Long Run'); await page.waitForTimeout(50);
    check((await toastText()).includes('Schedule updated'), 'schedule change toast');
    await click('[data-pf-action="editor-tab"][data-tab="routines"]');
    check(await page.locator('.pf-editor-routine').count() === 5, 'routines tab lists 5 routines');
    await click('[data-pf-action="editor-tab"][data-tab="phases"]');
    await page.locator('[data-pf-action="editor-weeks-inc"]').first().click(); await page.waitForTimeout(50);
    check(await page.locator('.pf-editor-phase .pf-stepper span').first().innerText() === '5 wk', 'weeks increment');
    await click('[data-pf-action="editor-save"]');
    check(await page.locator('.pf-app').getAttribute('data-screen') === 'plans', 'save returns to plans');
    check((await toastText()).includes('saved'), 'save toast visible');
    // PROGRESS
    await go({ screen: 'progress' });
    await click('[data-pf-action="progress-metric-set"][data-metric="conditioning"]');
    check((await text('.pf-progress')).includes('No conditioning sessions logged'), 'progress conditioning empty state');
    await click('[data-pf-action="progress-metric-set"][data-metric="strength"]');
    check(await page.locator('.pf-chart').count() > 0, 'strength chart visible');
    await page.locator('.pf-chart[tabindex="0"]').first().focus();
    await page.keyboard.press('End'); await page.waitForTimeout(30);
    check((await text('[data-pf-chart-readout]')).includes('Nov'), 'chart keyboard readout');
    await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(30);
    check((await text('[data-pf-chart-readout]')).length > 3, 'chart arrow left readout');
    await click('[data-pf-action="progress-period"][data-period="Custom"]');
    check(await page.locator('.pf-sheet').isVisible(), 'custom range sheet');
    await page.fill('[data-pf-custom-start]', '2026-11-05'); await page.fill('[data-pf-custom-end]', '2026-11-25');
    await click('[data-pf-action="apply-custom-range"]');
    check((await toastText()).includes('Custom range applied'), 'custom range toast');
    check(await page.locator('[data-pf-action="progress-period"][data-period="Custom"]').getAttribute('aria-pressed') === 'true', 'custom period pressed');
    await click('[data-pf-action="records-group"][data-group="running"]');
    check((await text('.pf-pr-table')).includes('5K'), 'records group running updates table');
    // TRAIN quick + routine
    await go({ screen: 'train' });
    await click('[data-pf-action="select-routine"][data-routine="lower"]');
    check((await text('.pf-preview')).includes('Lower Strength'), 'routine select preview');
    await page.locator('.pf-routine', { hasText: 'Lunch Break Express' }).locator('[data-pf-action="toggle-routine-fav"]').click(); await page.waitForTimeout(50);
    check((await toastText()).includes('favourites'), 'favourite routine toast');
    await click('[data-pf-action="routine-filter"][data-filter="favourites"]');
    check(await page.locator('.pf-routine').count() === 4, 'favourites filter');
    await click('[data-pf-action="quick-start"][data-kind="mobility"]');
    check(await page.locator('.pf-sheet').isVisible(), 'quick mobility sheet');
    await page.keyboard.press('Escape');
    await click('[data-pf-action="routine-details"]');
    check((await text('.pf-sheet')).includes('Lower Strength'), 'routine details sheet');
    await page.keyboard.press('Escape');
    // ACTIVE normal flow
    await go({ screen: 'home' });
    await click('.pf-today [data-pf-action="start-today"]');
    check(await page.locator('.pf-app').getAttribute('data-screen') === 'active', 'start today opens active');
    check((await text('.pf-logbtn')).includes('Log set 2'), 'active starts at set 2');
    await click('.pf-logbtn');
    check((await text('.pf-logbtn')).includes('Log set 3'), 'logging advances set');
    check((await text('.pf-activebar__sets')).includes('2 / 10'), 'session progress updates');
    await click('[data-pf-action="active-effort"][data-value="3"]');
    check(await page.locator('[data-pf-action="active-effort"][data-value="3"]').getAttribute('aria-pressed') === 'true', 'effort selection');
    await page.locator('[data-pf-action="active-ex"][data-index="1"]').click(); await page.waitForTimeout(50);
    check((await text('#pf-ex-title')).includes('Barbell Row'), 'exercise tab switches');
    check((await text('.pf-logbtn')).includes('Log set 1'), 'other exercise starts at set 1');
    await page.locator('.pf-exhead [data-pf-action="active-menu"]').click(); await page.waitForTimeout(40);
    await page.locator('.pf-menu__item', { hasText: 'Focus mode' }).click(); await page.waitForTimeout(60);
    check(await page.locator('.pf-app.is-focus-mode').count() === 1, 'focus mode toggles');
    await page.locator('.pf-exhead [data-pf-action="active-menu"]').click(); await page.waitForTimeout(40);
    await page.locator('.pf-menu__item', { hasText: 'Focus mode' }).click(); await page.waitForTimeout(60);
    await page.locator('.pf-exhead [data-pf-action="active-menu"]').click(); await page.waitForTimeout(40);
    await page.locator('.pf-menu__item', { hasText: 'Add session note' }).click(); await page.waitForTimeout(40);
    await page.fill('[data-pf-note-input]', 'Strong bar speed today.');
    await click('[data-pf-action="save-session-note"]');
    check((await text('.pf-active-note')).includes('Strong bar speed'), 'session note saved');
    await click('[data-pf-action="exercise-info"]');
    check((await text('.pf-sheet')).includes('Barbell Row'), 'exercise info sheet');
    await page.keyboard.press('Escape');
    // rest controls
    const restBefore = await text('.pf-rest-time');
    await click('[data-pf-action="rest-plus"]');
    check((await text('.pf-rest-time')) !== restBefore, 'rest plus changes time');
    const alertsBefore = await page.locator('[data-pf-action="rest-alerts"]').getAttribute('aria-pressed');
    await click('[data-pf-action="rest-alerts"]');
    check(await page.locator('[data-pf-action="rest-alerts"]').getAttribute('aria-pressed') !== alertsBefore, 'rest alerts toggle');
    await click('[data-pf-action="rest-alerts"]');
    await click('[data-pf-action="rest-skip"]');
    check((await text('.pf-rest-status')).toLowerCase() === 'ready', 'rest skip sets ready');
    // log remaining sets on Row to complete exercise (3 sets)
    await click('.pf-logbtn');
    await click('.pf-logbtn');
    await click('.pf-logbtn');
    check((await text('#pf-ex-title')).includes('Overhead Press'), 'auto-advance after completing exercise');
    // pause/finish dialog
    await page.locator('[data-pf-action="active-pause"]').first().click(); await page.waitForTimeout(50);
    check(await page.locator('.pf-paused-banner').isVisible(), 'pause shows banner');
    await click('.pf-paused-banner [data-pf-action="active-pause"]');
    check(await page.locator('.pf-paused-banner').count() === 0, 'resume hides banner');
    // finish early dialog cancel
    await click('.pf-activebar [data-pf-action="finish-workout"]');
    check(await page.locator('.pf-dialog').isVisible(), 'finish early dialog');
    await page.locator('.pf-dialog [data-pf-close]').click(); await page.waitForTimeout(40);
    check(await page.locator('.pf-dialog').count() === 0, 'finish dialog cancel');
    // ACTIVE edited: log set 3 then edit set 1
    await go({ screen: 'active', scenario: 'edited', vp: '390x844' });
    await page.setViewportSize({ width: 390, height: 844 });
    check((await text('.pf-logbtn')).includes('Log set 3'), 'edited scenario starts set 3');
    await page.locator('[data-pf-action="edit-set"][data-index="0"]').click(); await page.waitForTimeout(40);
    check(await page.locator('.pf-sheet').isVisible(), 'edit set sheet opens');
    await page.fill('[data-edit-field="w"]', '85'); await page.fill('[data-edit-field="r"]', '6');
    await page.locator('button[type="submit"]', { hasText: 'Update set' }).click(); await page.waitForTimeout(60);
    check(await page.locator('.pf-sheet').count() === 0, 'edit set saves and closes');
    check((await text('.pf-setrow--done')).includes('85'), 'edited set value in ledger');
    await page.locator('[data-pf-action="edit-set"][data-index="0"]').click(); await page.waitForTimeout(40);
    await click('[data-pf-action="skip-set"][data-index="0"]');
    check(await page.locator('.pf-sheet').count() === 0, 'skip from edit sheet closes');
    check((await text('#pf-ex-title')).includes('Barbell Bench Press') && (await text('.pf-logbtn')).includes('Log set 3'), 'skipping completed set leaves next set current');
    // scenario checks
    for (const [scenario, sel, needle] of [
      ['unilateral', '.pf-unilateral-grid', 'Left'],
      ['bodyweight', '.pf-exercise-card', 'Added load'],
      ['rpe', '.pf-effort__label', 'RPE'],
      ['superset', '.pf-exhead', 'A1'],
      ['long', '.pf-exrail', 'Walking Lunge'],
      ['completed', '.pf-active-complete', 'All working sets logged'],
      ['paused', '.pf-paused-banner', 'Session paused'],
    ]) {
      await go({ screen: 'active', scenario, vp: '390x844' });
      await page.setViewportSize({ width: 390, height: 844 });
      check((await text(sel)).toLowerCase().includes(needle.toLowerCase()), `scenario ${scenario} renders ${needle}`);
    }
    await go({ screen: 'active', scenario: 'focus', vp: '1440x900' });
    await page.setViewportSize({ width: 1440, height: 900 });
    check(await page.locator('.pf-rail').isHidden(), 'focus mode hides rail');
    await go({ screen: 'active', scenario: 'superset' });
    await click('.pf-logbtn');
    check((await text('#pf-ex-title')).includes('Overhead Press'), 'superset log switches to partner');
    // HISTORY
    await go({ screen: 'history' });
    const rowCount = await page.locator('.pf-history-row').count();
    check(rowCount === 9, 'history rows 9');
    await click('[data-pf-action="history-filter"][data-filter="running"]');
    check(await page.locator('.pf-history-row').count() === 3, 'history filter running');
    await page.fill('#pf-history-search', '5K'); await page.waitForTimeout(60);
    check(await page.locator('.pf-history-row').count() === 1, 'history search combines filter');
    await page.fill('#pf-history-search', 'zzzz'); await page.waitForTimeout(60);
    check((await text('.pf-history-list')).includes('No activities match'), 'history honest empty search state');
    await click('[data-pf-action="history-clear"]');
    check(await page.locator('.pf-history-row').count() === 9, 'history clear filters');
    await page.locator('[data-pf-action="history-select"][data-id="lower-strength"]').click(); await page.waitForTimeout(50);
    check((await text('.pf-history-detail')).includes('Lower Strength'), 'desktop select updates history detail');
    await click('[data-pf-action="history-select"][data-id="lower-strength"] .pf-history-detail__actions [data-pf-action="open-activity"]').catch(() => {});
    // actually open full detail button is in detail panel
    await page.locator('.pf-history-detail [data-pf-action="open-activity"]').click(); await page.waitForTimeout(60);
    check((await text('.pf-activity-detail')).includes('Lower Strength'), 'open full strength detail');
    // mobile history row navigates
    await page.setViewportSize({ width: 390, height: 844 });
    await go({ screen: 'history', vp: '390x844' });
    await page.locator('[data-pf-action="history-select"][data-id="long-run"]').click(); await page.waitForTimeout(60);
    check(await page.locator('.pf-app').getAttribute('data-screen') === 'running-detail', 'mobile history row navigates to running detail');
    await click('[data-pf-action="run-detail-menu"]');
    await page.locator('.pf-menu__item', { hasText: 'Delete run' }).click(); await page.waitForTimeout(40);
    check(await page.locator('.pf-dialog').isVisible(), 'run delete dialog');
    await page.keyboard.press('Escape');
    // LIBRARY
    await go({ screen: 'library' });
    await page.fill('#pf-lib-search', 'press'); await page.waitForTimeout(60);
    check(await page.locator('.pf-librow').count() >= 1, 'library search');
    await page.fill('#pf-lib-search', ''); await page.waitForTimeout(50);
    await click('[data-pf-action="library-category"][data-category="Mobility"]');
    check((await text('.pf-lib-list')).includes("World's Greatest Stretch") && !(await text('.pf-lib-list')).includes('Barbell Bench Press'), 'library category mobility');
    await click('[data-pf-action="library-category"][data-category="all"]');
    check(await page.locator('.pf-librow').count() === 12, 'library category all restores');
    await page.locator('[data-pf-action="library-select"][data-exercise="back-squat"]').click(); await page.waitForTimeout(50);
    check((await text('.pf-lib-preview')).includes('Back Squat'), 'desktop library select preview');
    await page.locator('.pf-librow [data-pf-action="favourite-exercise"][data-exercise="back-squat"]').click(); await page.waitForTimeout(50);
    check((await toastText()).includes('favourites'), 'favourite exercise toast');
    await page.setViewportSize({ width: 390, height: 844 });
    await go({ screen: 'library', vp: '390x844' });
    await page.locator('[data-pf-action="library-select"][data-exercise="back-squat"]').click(); await page.waitForTimeout(60);
    check(await page.locator('.pf-app').getAttribute('data-screen') === 'exercise-detail', 'mobile library row opens exercise detail');
    check((await text('.pf-exercise-detail')).includes('Back Squat'), 'exercise detail reflects selection');
    await click('[data-pf-action="exercise-tab"][data-tab="history"]');
    check(await page.locator('.pf-ex-history-chart .pf-chart').isVisible(), 'exercise detail history tab');
    await click('[data-pf-action="exercise-tab"][data-tab="technique"]');
    check((await text('.pf-exercise-detail')).toLowerCase().includes('technique guide'), 'exercise detail technique tab');
    // RECOVERY
    await go({ screen: 'recovery' });
    await click('[data-pf-action="open-recovery-metric"][data-metric="sleep"]');
    check(await page.locator('.pf-app').getAttribute('data-screen') === 'recovery-metric', 'recovery metric opens');
    check((await text('.pf-recovery-metric')).includes('Sleep duration'), 'recovery metric sleep');
    await click('[data-pf-action="recovery-metric-tab"][data-metric="hrv"]');
    check((await text('.pf-recovery-metric')).includes('Heart rate variability'), 'recovery metric tab hrv');
    await click('[data-pf-action="recovery-sync"]').catch(() => {});
    // CHECKIN
    await go({ screen: 'checkin', vp: '390x844' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-pf-action="checkin-rating"][data-field="sleepQuality"][data-value="4"]').click(); await page.waitForTimeout(40);
    await page.locator('[data-pf-action="checkin-rating"][data-field="energy"][data-value="4"]').click(); await page.waitForTimeout(40);
    await page.locator('[data-pf-action="checkin-rating"][data-field="mood"][data-value="4"]').click(); await page.waitForTimeout(40);
    await page.locator('form.pf-checkin-form button[type="submit"]').click(); await page.waitForTimeout(50);
    check((await toastText()).includes('Choose a rating'), 'checkin validation blocks cleared ratings');
    await page.locator('[data-pf-action="checkin-rating"][data-field="sleepQuality"][data-value="5"]').click(); await page.waitForTimeout(40);
    await page.locator('[data-pf-action="checkin-rating"][data-field="energy"][data-value="3"]').click(); await page.waitForTimeout(40);
    await page.locator('[data-pf-action="checkin-rating"][data-field="mood"][data-value="4"]').click(); await page.waitForTimeout(40);
    await page.locator('[data-pf-action="checkin-sore"][data-area="Hamstrings"]').click(); await page.waitForTimeout(40);
    check(await page.locator('[data-pf-action="checkin-sore"][data-area="Hamstrings"]').getAttribute('aria-pressed') === 'true', 'checkin soreness toggle');
    await page.locator('form.pf-checkin-form button[type="submit"]').click(); await page.waitForTimeout(50);
    check((await toastText()).includes('Daily check-in saved'), 'checkin save toast');
    // SETTINGS
    await go({ screen: 'settings' });
    await click('[data-pf-action="setting-units"][data-value="lbs"]');
    check(await page.locator('[data-pf-action="setting-units"][data-value="lbs"]').getAttribute('aria-pressed') === 'true', 'settings units toggle');
    await page.selectOption('select[data-key="weekStart"]', 'Sunday'); await page.waitForTimeout(40);
    check((await toastText()).includes('Setting saved'), 'settings select saved');
    await page.locator('input[data-pf-change="setting-toggle"][data-key="restAlerts"]').click(); await page.waitForTimeout(40);
    check((await toastText()).length > 0, 'settings switch toast');
    await click('[data-pf-action="setting-theme"][data-value="light"]');
    check(await page.locator('.pf-app').getAttribute('data-theme') === 'light', 'settings theme switch');
    await click('[data-pf-action="danger-reset-open"]');
    check(await page.locator('.pf-dialog').isVisible(), 'danger reset dialog');
    await page.locator('.pf-dialog [data-pf-close]').click(); await page.waitForTimeout(40);
    check(await page.locator('.pf-dialog').count() === 0, 'danger reset cancel');
    // PROFILE
    await go({ screen: 'profile', vp: '390x844' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.fill('input[data-field="name"]', 'Sam Rivera');
    await click('[data-pf-action="profile-sex"][data-value="female"]');
    check(await page.locator('[data-pf-action="profile-sex"][data-value="female"]').getAttribute('aria-pressed') === 'true', 'profile sex explicit selection');
    await click('[data-pf-action="profile-goal"][data-goal="Running"]');
    await page.locator('button[type="submit"]', { hasText: 'Save changes' }).click(); await page.waitForTimeout(80);
    check(await page.locator('.pf-app').getAttribute('data-screen') === 'settings', 'profile save navigates settings');
    check((await toastText()).includes('Profile saved'), 'profile save toast');
    // CONNECTED
    await go({ screen: 'connected', vp: '390x844' });
    await page.setViewportSize({ width: 1450, height: 900 });
    await page.setViewportSize({ width: 1440, height: 900 });
    await go({ screen: 'connected' });
    check(await page.locator('.pf-conn-card').count() === 3, 'connected cards 3');
    await page.locator('input[data-pf-change="connected-field"][data-field="steps"]').click(); await page.waitForTimeout(40);
    check((await toastText()).includes('Steps'), 'connected field toggle toast');
    await click('[data-pf-action="connected-garmin-setup"]');
    check(await page.locator('.pf-sheet').isVisible(), 'garmin setup sheet');
    await page.fill('[data-pf-garmin-key]', 'synthetic-key');
    await click('[data-pf-action="connected-garmin-save"]');
    check((await text('.pf-connected')).includes('Connected'), 'garmin connected');
    await click('[data-pf-action="backup-create-open"]').catch(() => {});
    // BACKUP
    await go({ screen: 'backup', vp: '390x844' });
    await page.setViewportSize({ width: 390, height: 844 });
    await click('[data-pf-action="backup-create-open"]');
    check(await page.locator('.pf-sheet').isVisible(), 'backup create sheet');
    await page.fill('[data-pf-backup-pass]', 'short'); await page.fill('[data-pf-backup-pass2]', 'short');
    await click('[data-pf-action="backup-create"]');
    check((await toastText()).includes('at least 8'), 'backup password validation');
    await page.fill('[data-pf-backup-pass]', 'synthetic-pass'); await page.fill('[data-pf-backup-pass2]', 'synthetic-pass');
    await click('[data-pf-action="backup-create"]');
    await page.waitForTimeout(1000);
    check((await text('.pf-backup-status h2')).includes('Today'), 'backup created updates status');
    await click('[data-pf-action="backup-restore-open"]');
    await click('[data-pf-action="backup-preview-file"]');
    check((await text('.pf-sheet')).includes('What is inside'), 'restore preview');
    await click('[data-pf-action="restore-merge"]');
    check((await toastText()).includes('merged'), 'restore merge toast');
    // RUN LIVE
    await go({ screen: 'run-live', vp: '390x844', freeze: '0' });
    await page.setViewportSize({ width: 390, height: 844 });
    const dist0 = await text('.pf-run-distance');
    const time0 = await text('.pf-run-elapsed');
    await page.waitForTimeout(1200);
    check((await text('.pf-run-elapsed')) !== time0, 'live run timer advances elapsed time');
    await page.waitForTimeout(1200);
    const dist1 = await text('.pf-run-distance');
    check(dist1 !== dist0, 'live run timer advances distance');
    await click('.pf-run-controls [data-pf-action="run-pause"]');
    const distP = await text('.pf-run-distance'); await page.waitForTimeout(1100);
    check((await text('.pf-run-distance')) === distP, 'run pause freezes distance');
    await click('.pf-run-controls [data-pf-action="run-pause"]');
    await click('[data-pf-action="run-lap"]');
    check((await text('.pf-run-splits')).includes('Km 5'), 'lap adds split');
    await click('.pf-run-controls [data-pf-action="run-finish"]');
    check(await page.locator('.pf-dialog').isVisible(), 'run finish dialog');
    await page.locator('.pf-dialog [data-pf-action="dialog-confirm"]').click().catch(async () => { await page.locator('.pf-dialog .pf-btn--primary').click(); });
    await page.waitForTimeout(80);
    check(await page.locator('.pf-app').getAttribute('data-screen') === 'running-detail', 'finish run opens running detail');
    // FINISH
    await go({ screen: 'finish', vp: '390x844' });
    await page.setViewportSize({ width: 390, height: 844 });
    await click('[data-pf-action="finish-mood"][data-mood="Hard"]');
    check(await page.locator('[data-pf-action="finish-mood"][data-mood="Hard"]').getAttribute('aria-pressed') === 'true', 'finish mood select');
    await click('[data-pf-action="share"]').catch(() => {});
    await page.locator('[data-pf-nav="share"]').first().click(); await page.waitForTimeout(60);
    check(await page.locator('.pf-app').getAttribute('data-screen') === 'share', 'finish share opens share studio');
    // SHARE
    await go({ screen: 'share' });
    await click('[data-pf-action="share-template"][data-template="minimal"]');
    check((await text('.pf-share-card')).includes('Upper') && (await text('.pf-share-card')).includes('Strength'), 'share minimal template');
    await click('[data-pf-action="share-template"][data-template="split"]');
    check(await page.locator('.pf-share-card__split').isVisible(), 'share split template');
    await click('[data-pf-action="share-dark"][data-value="false"]');
    check(await page.locator('.pf-share-canvas.is-light').count() === 1, 'share light card');
    await click('[data-pf-action="share-format"][data-value="9:16"]');
    check(await page.locator('.pf-share-canvas--story').count() === 1, 'share story format');
    await page.locator('input[data-pf-change="share-toggle"][data-key="route"]').click(); await page.waitForTimeout(40);
    check((await toastText()).includes('route'), 'share toggle toast');
    await click('[data-pf-action="share-copy"]');
    check((await toastText()).includes('Caption copied'), 'share copy toast');
    // ONBOARDING
    await go({ screen: 'onboarding', vp: '390x844' });
    await page.setViewportSize({ width: 390, height: 844 });
    await click('[data-pf-action="ob-start-new"]');
    check((await text('.pf-ob-main')).includes('Tell us about you'), 'onboarding step 2');
    await page.locator('#pf-ob-form button[type="submit"]').click(); await page.waitForTimeout(50);
    check(await page.locator('#pf-ob-error').isVisible(), 'onboarding requires sex');
    await click('[data-pf-action="ob-sex"][data-value="female"]');
    await page.fill('input[data-field="name"]', 'Jordan Lee');
    await page.locator('#pf-ob-form button[type="submit"]').click(); await page.waitForTimeout(60);
    check((await text('.pf-ob-main')).includes('You’re ready'), 'onboarding step 3');
    await click('[data-pf-action="ob-finish"]');
    check(await page.locator('.pf-app').getAttribute('data-screen') === 'home', 'onboarding finishes to home');
    check((await text('.pf-home-head h1')).includes('Jordan'), 'onboarding updates profile name');
    // COMPONENTS overlays
    await go({ screen: 'components' });
    await click('[data-pf-action="kit-sheet"]');
    check(await page.locator('.pf-sheet').isVisible(), 'kit sheet opens');
    await click('[data-pf-action="kit-sheet-pick"][data-value="B"]');
    check(await page.locator('[data-pf-action="kit-sheet-pick"][data-value="B"]').evaluate((el) => el.classList.contains('is-selected')), 'kit option selection');
    await click('[data-pf-action="kit-sheet-save"]');
    check(await page.locator('.pf-sheet').count() === 0, 'kit sheet save closes');
    await click('[data-pf-action="kit-dialog"]');
    check(await page.locator('.pf-dialog').isVisible(), 'kit dialog opens');
    await page.locator('.pf-dialog [data-pf-close]').click(); await page.waitForTimeout(40);
    await click('[data-pf-action="kit-menu"]');
    check(await page.locator('.pf-menu').isVisible(), 'kit menu opens');
    await page.keyboard.press('Escape'); await page.waitForTimeout(40);
    await click('[data-pf-action="kit-toast"]');
    check((await toastText()).length > 0, 'kit toast');
    await click('[data-pf-action="kit-step-inc"]');
    check((await text('.pf-stepper span')) === '3', 'kit stepper increment');
    // empty states
    await go({ screen: 'home', athlete: 'empty' });
    check((await text('.pf-home')).includes('No readiness data yet'), 'empty home no readiness');
    check((await text('.pf-home')).includes('No workout planned yet'), 'empty home no workout');
    await go({ screen: 'progress', athlete: 'empty' });
    check((await text('.pf-progress')).includes('No training data yet'), 'empty progress');
    await go({ screen: 'history', athlete: 'empty' });
    check((await text('.pf-page')).includes('No activity history yet'), 'empty history');
    await go({ screen: 'recovery', athlete: 'empty' });
    check((await text('.pf-recovery')).includes('No recovery data yet'), 'empty recovery');
    await go({ screen: 'recovery-metric', athlete: 'empty' });
    check((await text('.pf-page')).includes('No measured recovery data'), 'empty recovery metric');
    await go({ screen: 'plans', athlete: 'empty' });
    check((await text('.pf-plans')).includes('No active program yet'), 'empty plans');
    // returning / deload / missed / rest visible states
    await go({ screen: 'home', athlete: 'returning' });
    check((await text('.pf-home')).includes('Welcome back'), 'returning state greeting');
    check((await text('.pf-ready')).includes('Rebuilding'), 'returning readiness label');
    await go({ screen: 'home', athlete: 'deload' });
    check((await text('.pf-home')).includes('Deload week'), 'deload state chip');
    await go({ screen: 'home', athlete: 'missed' });
    check((await text('.pf-home')).includes('One missed session'), 'missed state banner');
    await go({ screen: 'home', athlete: 'rest' });
    check((await text('.pf-today')).includes('Rest Day'), 'rest day card');
    check((await text('.pf-rail__profile')).includes('Week'), 'rail profile visible');
    await go({ screen: 'plans' });
    await click('[data-pf-action="rail-toggle"]');
    check(await page.locator('.pf-rail.is-collapsed').count() === 1, 'desktop rail collapse');
    await click('[data-pf-action="rail-toggle"]');
    check(await page.locator('.pf-rail.is-collapsed').count() === 0, 'desktop rail expand');

    if (errors.length) failures.push('interaction page errors: ' + errors.join('; '));
    await page.close();
  });

  // ── 3. Responsive layout, 44px targets, accessible names, h1 ─────────────
  await section('B+ layout, 44px targets and accessible names (core 9 viewports × 2 themes × Teal/Blue; extended 390/768/1440; active scenarios)', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(12000);
    let loadErrors = [];
    page.on('pageerror', (error) => loadErrors.push(error?.message || String(error)));
    const external = [];
    await page.route('**/*', (route) => {
      const u = new URL(route.request().url());
      if (u.hostname === '127.0.0.1' || u.protocol === 'data:' || u.protocol === 'blob:') return route.continue();
      external.push(u.href);
      return route.abort();
    });
    const open = async (params) => {
      const merged = { embed: '1', freeze: '1', concept: 'performance-teal', screen: 'home', theme: 'dark', vp: '390x844', athlete: 'populated', scenario: 'normal', ...params };
      const [w, h] = merged.vp.split('x').map(Number);
      await page.setViewportSize({ width: w, height: h });
      loadErrors = [];
      await page.goto(`${BASE}/prototype/studio3/index.html?${new URLSearchParams(merged)}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__studio3Ready === true, null, { timeout: 12000 });
      await page.waitForTimeout(12);
    };
    const report = async () => page.evaluate(() => {
      const mount = document.querySelector('.s3-app');
      const app = document.querySelector('.pf-app');
      if (!app || !mount) return { missing: true };
      const sc = app.querySelector('.pf-scroll');
      const isVisible = (el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return false;
        for (let node = el; node && node !== app; node = node.parentElement) {
          const cs = getComputedStyle(node);
          if (cs.display === 'none' || cs.visibility === 'hidden') return false;
          if (node !== el && Number(cs.opacity) <= 0.05) return false;
        }
        return true;
      };
      const controls = [...app.querySelectorAll('button, a[href], input, select, textarea, summary, [role="button"], [role="tab"]')].filter(isVisible);
      const small = controls.filter((el) => {
        if (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio')) {
          const lab = el.closest('label');
          if (lab) { const lr = lab.getBoundingClientRect(); if (lr.width >= 43.5 && lr.height >= 43.5) return false; }
        }
        if (el.getAttribute('data-pf-point') !== null) return false;
        const r = el.getBoundingClientRect();
        return r.width < 43.5 || r.height < 43.5;
      }).map((el) => `${el.tagName}.${String(el.className || '').slice(0, 26)}:${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
      const nameOf = (el) => {
        const labelledby = el.getAttribute('aria-labelledby');
        const aria = el.getAttribute('aria-label') || (labelledby ? labelledby.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ').trim() : '');
        if (aria) return aria;
        if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') {
          if (el.id) { const lab = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (lab && lab.textContent.trim()) return lab.textContent.trim(); }
          const wrap = el.closest('label');
          if (wrap && wrap.textContent.trim()) return wrap.textContent.trim();
          return el.getAttribute('title') || '';
        }
        return (el.innerText || el.textContent || el.getAttribute('title') || '').trim();
      };
      const unnamed = controls.filter((el) => !nameOf(el)).map((el) => `${el.tagName}.${String(el.className || '').slice(0, 26)}`);
      return {
        missing: false,
        overflowX: sc ? Math.max(0, sc.scrollWidth - sc.clientWidth) : -1,
        docOverflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        h1: [...app.querySelectorAll('h1')].filter(isVisible).length,
        small, unnamed,
        accent: app.getAttribute('data-accent'), theme: app.getAttribute('data-theme'), screen: app.getAttribute('data-screen'),
        controls: controls.length,
      };
    });
    const inspect = async (tag, expect) => {
      const r = await report();
      if (r.missing) { failures.push(`${tag}: missing app`); return; }
      if (r.overflowX > 1) failures.push(`${tag}: surface overflowX ${r.overflowX}px`);
      if (r.docOverflow > 1) failures.push(`${tag}: document overflow ${r.docOverflow}px`);
      if (r.small.length) failures.push(`${tag}: sub-44px targets ${r.small.slice(0, 5).join(', ')}`);
      if (r.unnamed.length) failures.push(`${tag}: unnamed controls ${r.unnamed.slice(0, 5).join(', ')}`);
      if (r.h1 !== 1) failures.push(`${tag}: expected 1 visible h1, found ${r.h1}`);
      if (loadErrors.length) failures.push(`${tag}: page errors ${loadErrors.join('; ')}`);
      if (expect) {
        if (r.accent !== expect.accent) failures.push(`${tag}: rendered accent ${r.accent}`);
        if (r.theme !== expect.theme) failures.push(`${tag}: rendered theme ${r.theme}`);
        if (r.screen !== expect.screen) failures.push(`${tag}: rendered screen ${r.screen}`);
      }
      check(true, tag);
    };
    for (const concept of ACCENTS) {
      for (const theme of THEMES) {
        for (const vp of VIEWPORTS) {
          for (const screen of CORE) {
            await open({ concept, theme, vp: vp.id, screen });
            await inspect(`${concept} ${theme} ${vp.id} ${screen}`, { accent: concept === 'performance-teal' ? 'teal' : 'blue', theme, screen });
          }
        }
      }
    }
    for (const concept of ACCENTS) {
      for (const theme of THEMES) {
        for (const screen of EXT) {
          await open({ concept, theme, vp: '390x844', screen });
          await inspect(`${concept} ${theme} 390x844 ${screen}`, { accent: concept === 'performance-teal' ? 'teal' : 'blue', theme, screen });
        }
      }
      for (const vp of ['768x1024', '1440x900']) {
        for (const screen of EXT) {
          await open({ concept, theme: 'dark', vp, screen });
          await inspect(`${concept} dark ${vp} ${screen}`, { accent: concept === 'performance-teal' ? 'teal' : 'blue', theme: 'dark', screen });
        }
      }
    }
    for (const concept of ACCENTS) {
      for (const scenario of ['normal', 'long', 'superset', 'unilateral', 'bodyweight', 'rpe', 'paused', 'completed', 'edited', 'focus']) {
        await open({ concept, theme: 'dark', vp: '390x844', screen: 'active', scenario });
        await inspect(`${concept} dark 390x844 active ${scenario}`, { accent: concept === 'performance-teal' ? 'teal' : 'blue', theme: 'dark', screen: 'active' });
      }
      for (const scenario of ['unilateral', 'bodyweight', 'rpe']) {
        await open({ concept, theme: 'dark', vp: '320x568', screen: 'active', scenario });
        await inspect(`${concept} dark 320x568 active ${scenario}`, { accent: concept === 'performance-teal' ? 'teal' : 'blue', theme: 'dark', screen: 'active' });
      }
    }
    check(external.length === 0, `B+ prototype pages make no external network requests (${external.slice(0, 3).join(', ')})`);
    await page.close();
  });

  // ── 4. 200% root text at 390×844 ─────────────────────────────────────────
  await section('B+ 200% text at 390×844 (all 23 screens × Teal/Blue: no horizontal overflow or clipped labels)', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    for (const concept of ACCENTS) {
      for (const screen of ALL_SCREENS) {
        await page.goto(`${BASE}/prototype/studio3/index.html?embed=1&freeze=1&concept=${concept}&screen=${screen}&theme=dark&vp=390x844`, { waitUntil: 'load' });
        await page.waitForFunction(() => window.__studio3Ready === true);
        await page.addStyleTag({ content: 'html { font-size: 32px !important; }' });
        await page.waitForTimeout(25);
        const r = await page.evaluate(() => {
          const app = document.querySelector('.pf-app');
          const sc = document.querySelector('.pf-scroll');
          const clipped = [...app.querySelectorAll('button, h1, h2, h3, p, dd, strong, span, a, summary, label')].filter((el) => {
            if (el.closest('.pf-sr-only, .pf-share-card')) return false;
            if (el.getAttribute('data-pf-point') !== null) return false;
            const cs = getComputedStyle(el);
            if (!(cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis')) return false;
            return el.scrollWidth > el.clientWidth + 2;
          }).slice(0, 4).map((el) => `${el.tagName}.${String(el.className || '').slice(0, 24)}`);
          const beyond = [];
          app.querySelectorAll('.pf-scroll *').forEach((el) => {
            if (el.closest('.pf-timeline-scroll, .pf-table-wrap, .pf-exrail, .pf-metrictabs, .pf-tabs--scroll, .pf-week-strip, .pf-month-grid, .pf-calcard, .pf-rail, .pf-dock, .pf-overlay-layer, .pf-chart')) return;
            const rc = el.getBoundingClientRect();
            if (rc.width > 0 && rc.right > innerWidth + 2 && beyond.length < 4) beyond.push(`${el.tagName}.${String(el.className || '').slice(0, 22)}:${Math.round(rc.right)}`);
          });
          return {
            overflowX: sc ? Math.max(0, sc.scrollWidth - sc.clientWidth) : -1,
            docOverflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
            clipped, beyond,
          };
        });
        if (r.overflowX > 1 || r.docOverflow > 1 || r.clipped.length || r.beyond.length) {
          failures.push(`${concept} ${screen} 200% text: overflowX ${r.overflowX}, doc ${r.docOverflow}, clipped ${r.clipped.join(', ')}, beyond ${r.beyond.join(', ')}`);
        } else passed += 1;
      }
    }
    await page.close();
  });

  // ── 5. Colour-token contrast ─────────────────────────────────────────────
  await section('B+ colour-token contrast (WCAG 2.2 AA ≥4.5:1, Teal/Blue × dark/light)', async () => {
    const PAIRS = [
      ['--pf-ink', '--pf-bg'], ['--pf-ink', '--pf-panel'], ['--pf-ink', '--pf-panel-2'],
      ['--pf-muted', '--pf-bg'], ['--pf-muted', '--pf-panel'], ['--pf-muted', '--pf-panel-2'],
      ['--pf-faint', '--pf-bg'], ['--pf-faint', '--pf-panel'], ['--pf-faint', '--pf-panel-2'],
      ['--pf-action-ink', '--pf-action'], ['--pf-accent', '--pf-bg'], ['--pf-accent', '--pf-panel'], ['--pf-accent', '--pf-panel-2'],
      ['--pf-done', '--pf-bg'], ['--pf-done', '--pf-panel'], ['--pf-warning', '--pf-panel'], ['--pf-record', '--pf-panel'], ['--pf-danger', '--pf-panel'],
    ];
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    for (const concept of ACCENTS) {
      for (const theme of THEMES) {
        await page.goto(`${BASE}/prototype/studio3/index.html?embed=1&freeze=1&concept=${concept}&screen=home&theme=${theme}&vp=390x844`, { waitUntil: 'load' });
        await page.waitForFunction(() => window.__studio3Ready === true);
        const values = await page.evaluate((pairs) => {
          const app = document.querySelector('.pf-app');
          const resolve = (name) => {
            const el = document.createElement('span');
            el.style.cssText = `position:absolute;visibility:hidden;color:var(${name});`;
            app.appendChild(el);
            const value = getComputedStyle(el).color;
            el.remove();
            return value;
          };
          const out = {};
          for (const name of [...new Set(pairs.flat())]) out[name] = resolve(name);
          return out;
        }, PAIRS);
        for (const [fgName, bgName] of PAIRS) {
          const fg = parseColor(values[fgName]), bg = parseColor(values[bgName]);
          if (!fg || !bg) { failures.push(`${concept} ${theme}: cannot parse ${fgName}/${bgName}`); continue; }
          const ratio = contrast(fg, bg);
          if (ratio < 4.5) failures.push(`${concept} ${theme}: ${fgName} on ${bgName} contrast ${ratio.toFixed(2)}:1 < 4.5:1`);
          else passed += 1;
        }
      }
    }
    await page.close();
  });

  // ── 6. Keyboard, focus, overlays, reduced motion, narrow overlays ────────
  await section('B+ keyboard/focus/overlay checks (focus rings, focus trap, Escape return, chart keys, reduced motion, 320 overlay fit)', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(8000);
    for (const concept of ACCENTS) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${BASE}/prototype/studio3/index.html?embed=1&freeze=1&concept=${concept}&screen=home&theme=dark&vp=390x844`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__studio3Ready === true);
      await page.keyboard.press('Tab');
      const focus = await page.evaluate(() => {
        const el = document.activeElement; const cs = el ? getComputedStyle(el) : null;
        return { inside: !!el?.closest('.pf-app'), outlineStyle: cs?.outlineStyle, outlineWidth: cs?.outlineWidth };
      });
      check(focus.inside && focus.outlineStyle !== 'none' && parseFloat(focus.outlineWidth || '0') >= 2, `${concept}: keyboard Tab lands on a visible focus ring`);
      // Progress chart keyboard inspection
      await page.goto(`${BASE}/prototype/studio3/index.html?embed=1&freeze=1&concept=${concept}&screen=progress&theme=dark&vp=390x844`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__studio3Ready === true);
      await page.locator('.pf-chart[tabindex="0"]').first().focus();
      await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(40);
      const readout = (await page.locator('[data-pf-chart-readout]').first().innerText()).replace(/\s+/g, ' ').trim();
      check(readout.length > 4 && readout.includes('Nov'), `${concept}: chart keyboard ArrowLeft updates the readout`);
      // focus trap in sheet + Escape close
      await page.goto(`${BASE}/prototype/studio3/index.html?embed=1&freeze=1&concept=${concept}&screen=components&theme=dark&vp=390x844`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__studio3Ready === true);
      await page.locator('[data-pf-action="kit-sheet"]').focus();
      await page.keyboard.press('Enter'); await page.waitForTimeout(60);
      const modal = await page.locator('.pf-sheet').evaluate((el) => ({ role: el.getAttribute('role'), modal: el.getAttribute('aria-modal') }));
      check(modal.role === 'dialog' && modal.modal === 'true', `${concept}: bottom sheet has dialog semantics`);
      let trapped = true;
      for (let i = 0; i < 12; i += 1) {
        await page.keyboard.press('Tab');
        const inside = await page.evaluate(() => !!document.activeElement?.closest('.pf-sheet'));
        if (!inside) { trapped = false; break; }
      }
      check(trapped, `${concept}: focus trap keeps Tab inside the open sheet`);
      await page.keyboard.press('Escape'); await page.waitForTimeout(50);
      check(await page.locator('.pf-sheet').count() === 0, `${concept}: Escape dismisses sheet`);
      check(await page.evaluate(() => document.activeElement?.dataset?.pfAction === 'kit-sheet'), `${concept}: focus returns to sheet trigger`);
      // dialog semantics
      await page.locator('[data-pf-action="kit-dialog"]').click(); await page.waitForTimeout(50);
      const dlg = await page.locator('.pf-dialog').evaluate((el) => ({ role: el.getAttribute('role'), modal: el.getAttribute('aria-modal') }));
      check(dlg.role === 'alertdialog' && dlg.modal === 'true', `${concept}: confirmation dialog has alertdialog semantics`);
      await page.keyboard.press('Escape'); await page.waitForTimeout(50);
      // nav aria-current
      await page.goto(`${BASE}/prototype/studio3/index.html?embed=1&freeze=1&concept=${concept}&screen=progress&theme=dark&vp=390x844`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__studio3Ready === true);
      const current = await page.locator('.pf-dock__item[aria-current="page"]').innerText();
      check(current.trim() === 'Progress', `${concept}: mobile dock marks the current destination with aria-current`);
      // reduced motion
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`${BASE}/prototype/studio3/index.html?embed=1&freeze=1&concept=${concept}&screen=home&theme=dark&vp=390x844`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__studio3Ready === true);
      const duration = await page.locator('.pf-btn').first().evaluate((el) => getComputedStyle(el).transitionDuration);
      check(parseFloat(duration) < 0.01, `${concept}: prefers-reduced-motion collapses transitions (${duration})`);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      // 320 overlay fit
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(`${BASE}/prototype/studio3/index.html?embed=1&freeze=1&concept=${concept}&screen=active&theme=dark&vp=320x568`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__studio3Ready === true);
      await page.locator('.pf-exhead [data-pf-action="active-menu"]').click(); await page.waitForTimeout(50);
      await page.locator('.pf-menu__item', { hasText: 'Add session note' }).click(); await page.waitForTimeout(50);
      const overlayFit = await page.evaluate(() => {
        const layer = document.querySelector('.pf-overlay-layer'); const sheet = document.querySelector('.pf-sheet');
        if (!layer || !sheet) return { ok: false };
        const r = sheet.getBoundingClientRect();
        return { ok: layer.scrollWidth <= layer.clientWidth + 1 && r.left >= -1 && r.right <= innerWidth + 1, sw: layer.scrollWidth, cw: layer.clientWidth, right: Math.round(r.right) };
      });
      check(overlayFit.ok, `${concept}: 320×568 overlay sheet fits the viewport`);
      await page.keyboard.press('Escape');
    }
    await page.close();
  });

  // ── 7. Evidence completeness (Phase B + preserved Phase A) ────────────────
  await section('Phase B evidence completeness and preserved Phase A evidence', async () => {
    const manifest = JSON.parse(await readFile(path.join(PB, 'evidence/manifest.json'), 'utf8'));
    const sheets = JSON.parse(await readFile(path.join(PB, 'contact-sheets/manifest.json'), 'utf8'));
    check(manifest.failures.length === 0, `Phase B capture manifest has no failures (${manifest.failures.slice(0, 3).join('; ')})`);
    check(manifest.baseline.length === 20, 'baseline additions: 20 new-viewport captures (2 viewports × 2 themes × 5 screens)');
    check(manifest.baselineHires.length === 10, 'baseline high-resolution mobile captures: 10');
    check(manifest.conceptB.length === 90, 'Concept B comparison captures: 90 (9 viewports × 2 themes × 5 screens)');
    check(manifest.conceptBHires.length === 10, 'Concept B high-resolution mobile captures: 10');
    for (const accent of ['teal', 'blue']) {
      const p = manifest.performance[accent];
      check(p.core.length === 90, `${accent}: 90 core captures (9 viewports × 2 themes × 5 screens)`);
      check(p.hires.length === 10, `${accent}: 10 high-resolution mobile captures`);
      check(p.extended.length === 36, `${accent}: 36 extended mobile captures (18 screens × 2 themes)`);
      check(p.extendedDesktop.length === 18, `${accent}: 18 extended desktop captures`);
      check(p.states.length === 40, `${accent}: 40 state captures (home states, 10 active scenarios, empty screens × 2 themes)`);
    }
    check(manifest.workbench.length === 2, 'workbench captures: 2');
    const entries = [
      ...manifest.baseline, ...manifest.baselineHires, ...manifest.conceptB, ...manifest.conceptBHires,
      ...manifest.performance.teal.core, ...manifest.performance.teal.hires, ...manifest.performance.teal.extended, ...manifest.performance.teal.extendedDesktop, ...manifest.performance.teal.states,
      ...manifest.performance.blue.core, ...manifest.performance.blue.hires, ...manifest.performance.blue.extended, ...manifest.performance.blue.extendedDesktop, ...manifest.performance.blue.states,
      ...manifest.workbench,
    ];
    let missing = 0, tiny = 0, badShots = 0;
    for (const entry of entries) {
      const info = await stat(path.join(DOCS, entry.file)).catch(() => null);
      if (!info) missing += 1;
      else if (info.size < 1500) tiny += 1;
      if (entry.pageErrors && entry.pageErrors.length) badShots += 1;
      if (entry.overflowX > 1 || entry.docOverflow > 1) badShots += 1;
    }
    check(missing === 0, `all ${entries.length} Phase B screenshots exist on disk (${missing} missing)`);
    check(tiny === 0, `no empty/tiny screenshot files (${tiny})`);
    check(badShots === 0, `no screenshot recorded page errors or overflow (${badShots})`);
    check(sheets.sheets.length === 44, `44 contact sheets present: 18 viewport comparisons + 10 per-screen high-res mobile + 6 extended + 10 state sheets`);
    const sheetNames = new Set(sheets.sheets.map((s) => s.name));
    for (const required of ['compare-dark-320x568', 'compare-light-430x932', 'compare-dark-1920x1080', 'mobile-home-dark', 'mobile-plans-light', 'extended-teal-dark', 'extended-blue-light', 'extended-desktop-teal', 'states-home-teal', 'states-active-blue-light', 'states-empty-teal-dark']) {
      check(sheetNames.has(required), `required contact sheet present: ${required}.jpg`);
    }
    let badSheets = 0;
    for (const s of sheets.sheets) {
      const info = await stat(path.join(DOCS, s.file)).catch(() => null);
      if (!info || info.size < 20000) badSheets += 1;
    }
    check(badSheets === 0, `all contact sheets have readable image data (${badSheets} bad)`);
    const stateKeys = manifest.performance.teal.states.map((s) => `${s.screen}:${s.state}`);
    for (const req of ['home:empty', 'home:rest', 'home:deload', 'home:missed', 'home:returning', 'active:unilateral', 'active:completed', 'active:paused', 'active:edited', 'active:focus', 'progress:empty', 'history:empty', 'recovery:empty', 'plans:empty']) {
      check(stateKeys.includes(req), `required B+ state capture present: ${req}`);
    }
    // Phase A evidence remains untouched and valid
    const baseA = JSON.parse(await readFile(path.join(DOCS, 'screenshots/baseline/manifest.json'), 'utf8'));
    const afterA = JSON.parse(await readFile(path.join(DOCS, 'screenshots/after/manifest.json'), 'utf8'));
    check(baseA.scenes.length === 70 && baseA.failures.length === 0, 'Phase A baseline manifest preserved (70 scenes)');
    check(afterA.scenes.length === 150 && afterA.scenes.every((s) => s.pageErrors.length === 0), 'Phase A after manifest preserved (150 scenes)');
    check(await stat(path.join(DOCS, 'DELIVERY_REPORT.md')).then((s) => s.size > 1000), 'Phase A delivery report preserved');
    check(await stat(path.join(DOCS, 'phase-b/DELIVERY_REPORT.md')).then((s) => s.size > 1000), 'Phase B delivery report present');
    check(await stat(path.join(DOCS, 'phase-b/PARITY_AUDIT.md')).then((s) => s.size > 1000), 'Phase B functional parity audit present');
    check(await stat(path.join(DOCS, 'phase-b/GALLERY.md')).then((s) => s.size > 1000), 'Phase B gallery present');
  });
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

console.log(`\nAssertions passed: ${passed}; failures: ${failures.length}`);
if (failures.length) {
  console.error(failures.map((f) => ` - ${f}`).join('\n'));
  process.exitCode = 1;
}
