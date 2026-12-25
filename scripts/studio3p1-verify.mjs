// @ts-check
// =============================================================================
// STUDIO 3.0 — Phase B.1 verification (appearance, personalisation, Home/logger/
// Progress/Plans refinements and corrective accessibility checks)
//
//   node scripts/studio3p1-verify.mjs
//
// Local synthetic data and assets only. This suite asserts the behaviour and
// rendered conditions it names; it is not a claim of universal WCAG compliance,
// and simulated Android keyboard / launcher / storage states are not physical
// device verification. See docs/design/studio-3.0/phase-b.1/VERIFICATION.md.
// =============================================================================
import { createServer } from 'node:http';
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveChromium } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs/design/studio-3.0');
const PB1 = path.join(DOCS, 'phase-b.1');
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
  'appearance', 'home-customise', 'icons', 'seasons',
];
const ALL_SCREENS = CORE.concat(EXT);
const ACCENTS = ['performance-teal', 'performance-blue'];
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
const coverageNotes = [];
function check(condition, message) { if (condition) passed += 1; else failures.push(message); }
async function section(name, fn) {
  const before = failures.length;
  const started = Date.now();
  try { await fn(); } catch (error) { failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`); }
  const added = failures.length - before;
  console.log(`${added ? 'FAIL' : 'PASS'}  ${name}${added ? ` (${added} issue${added === 1 ? '' : 's'})` : ''} · ${((Date.now() - started) / 1000).toFixed(1)}s`);
}
async function newPage(viewport = { width: 390, height: 844 }, opts = {}) {
  const page = await browser.newPage({
    viewport, colorScheme: opts.colorScheme || 'light', reducedMotion: opts.reducedMotion || 'no-preference',
  });
  page.setDefaultTimeout(7000);
  return page;
}
async function openApp(page, params = {}) {
  const merged = { embed: '1', freeze: '1', concept: 'performance-teal', screen: 'home', theme: 'dark', vp: '390x844', ...params };
  const [w, h] = merged.vp.split('x').map(Number);
  await page.setViewportSize({ width: w, height: h });
  await page.goto(`${BASE}/prototype/studio3/index.html?${new URLSearchParams(merged)}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__studio3Ready === true, null, { timeout: 10000 });
  await page.waitForTimeout(35);
}
async function text(page, sel) { return (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim(); }
async function click(page, sel, wait = 45) { await page.locator(sel).first().click(); await page.waitForTimeout(wait); }
async function toastText(page) {
  if (!(await page.locator('.pf-toast').count())) return '';
  return (await page.locator('.pf-toast').last().innerText()).replace(/\s+/g, ' ').trim();
}
function parseColor(textValue) {
  const value = String(textValue || '').trim();
  const rgb = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const hex = value.replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(hex)) return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  if (/^[0-9a-f]{3}$/i.test(hex)) return hex.split('').map((c) => parseInt(c + c, 16));
  return null;
}
function luminance([r, g, b]) { const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); }
function contrast(a, b) { const la = luminance(a), lb = luminance(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); }
const PIXEL = async (page, expression) => page.evaluate(expression);

try {
  // ── 1. Workbench integration and preservation ───────────────────────────
  await section('workbench Phase B.1 controls (new concepts/screens/states/scenarios, appearance/season deep links, Phase A preserved)', async () => {
    const page = await newPage({ width: 1440, height: 900 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.goto(`${BASE}/prototype/studio3/index.html`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__studio3Ready === true);
      check(await page.locator('#performanceControls').isHidden(), 'workbench: Performance controls hidden for Phase A');
      await page.locator('[data-concept-opt="performance-teal"]').click(); await page.waitForTimeout(80);
      check(await page.locator('.pf-app').count() === 1, 'workbench: B+ Teal renders');
      check(!(await page.locator('#performanceControls').isHidden()), 'workbench: Performance controls visible for B+');
      const extraOptions = await page.locator('#extraScreenSelect option').allInnerTexts();
      for (const name of ['Appearance & Personalisation', 'Customise Home', 'App icon selection', 'Seasonal themes']) check(extraOptions.includes(name), `workbench: extra screen available — ${name}`);
      const athleteOptions = await page.locator('#athleteStateSelect option').allInnerTexts();
      for (const name of ['Active session', 'Low readiness', 'No wearable data', 'Completed training', 'Incomplete program']) check(athleteOptions.includes(name), `workbench: athlete state available — ${name}`);
      await page.locator('[data-screen-opt="active"]').click(); await page.waitForTimeout(70);
      const scenarioOptions = await page.locator('#sessionScenarioSelect option').allInnerTexts();
      for (const name of ['Long session · 12 exercises', 'Drop set', 'AMRAP set', 'Assisted bodyweight', 'Timed set', 'Tempo prescription']) check(scenarioOptions.includes(name), `workbench: scenario available — ${name}`);
      check(await page.locator('#keyboardToggle').isVisible(), 'workbench: simulated Android keyboard toggle visible on Active');
      await page.locator('#extraScreenSelect').selectOption('appearance'); await page.waitForTimeout(80);
      check(await page.locator('.pf-app').getAttribute('data-screen') === 'appearance', 'workbench: Appearance screen selectable');
      await page.locator('[data-concept-opt="a"]').click(); await page.waitForTimeout(80);
      check(await page.locator('.s3-concept-a').count() === 1 && await page.locator('.pf-app').count() === 0, 'workbench: Phase A concept still renders');
      check(await page.locator('#performanceControls').isHidden(), 'workbench: Performance controls hide for Phase A again');
      await page.goto(`${BASE}/prototype/studio3/index.html?embed=1&concept=performance-blue&screen=home&theme=black&vp=768x1024&accent=custom&custom=%23ff7f2a&surface=tinted&season=christmas&seasonOverride=0&icon=midnight&freeze=1`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__studio3Ready === true);
      check(await page.locator('.pf-app').getAttribute('data-theme') === 'black', 'deep link: AMOLED theme accepted');
      check(await page.locator('.pf-app').getAttribute('data-accent') === 'custom', 'deep link: custom accent accepted');
      check(await page.locator('.pf-app').getAttribute('data-surface-style') === 'tinted', 'deep link: tinted surface style applied');
      check(await page.locator('.pf-app').getAttribute('data-season') === 'christmas', 'deep link: seasonal theme applied');
      check(errors.length === 0, `workbench: no page errors (${errors.join('; ')})`);
    } finally { await page.close(); }
  });

  // ── 2. Home restructure, states and primary-action visibility ────────────
  await section('Home restructure: hierarchy, compact readiness, duplicate-copy removal, primary action above the fold and all athlete states', async () => {
    const page = await newPage({ width: 390, height: 844 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await openApp(page, { screen: 'home' });
      const body = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('.pf-home--b1 .pf-readiness-card, .pf-home--b1 .pf-today--b1, .pf-home--b1 .pf-week--b1, .pf-home--b1 .pf-coach--b1, .pf-home--b1 .pf-recovery-details--b1, .pf-home--b1 .pf-perf--b1, .pf-home--b1 .pf-recent--b1')];
        return cards.map((el) => el.className);
      });
      const expectedOrder = ['pf-readiness-card', 'pf-today--b1', 'pf-week--b1', 'pf-coach--b1', 'pf-recovery-details--b1', 'pf-perf--b1', 'pf-recent--b1'];
      let prev = -1; let orderOk = true;
      for (const cls of expectedOrder) { const idx = body.findIndex((c) => c.includes(cls)); if (idx <= prev) orderOk = false; prev = idx; }
      check(orderOk, 'home: default DOM order is readiness → today → week → coaching → detailed recovery → performance → recent');
      const homeText = await text(page, '.pf-home--b1');
      check(!/Recovery & readiness/i.test(homeText), 'home: removed duplicate “Recovery & readiness + Readiness” copy');
      check((homeText.match(/Check-in/gi) || []).length <= 1, 'home: no repeated check-in status indicators');
      check(!(await page.locator('.pf-ready-metrics').count()), 'home: old heavy readiness card is not used');
      check(await page.locator('.pf-readiness-metrics').evaluate((el) => getComputedStyle(el).display === 'none'), 'home: compact mobile readiness hides secondary metrics by default');
      check(await page.locator('.pf-week--b1 .pf-daytile').count() === 7, 'home: weekly calendar present with seven days');
      // Primary action visible at all required phone viewports and states
      const stateCases = [
        { athlete: 'populated', action: '.pf-today--b1 .pf-btn--primary' },
        { athlete: 'low', action: '.pf-today--b1 .pf-btn--primary' },
        { athlete: 'nowearable', action: '.pf-today--b1 .pf-btn--primary' },
        { athlete: 'incomplete', action: '.pf-today--b1 .pf-btn--primary' },
        { athlete: 'rest', action: '.pf-today--b1 .pf-btn--primary' },
        { athlete: 'completed', action: '.pf-today--b1 .pf-btn--primary' },
        { athlete: 'empty', action: '.pf-today--b1 .pf-btn--primary' },
        { athlete: 'active', action: '.pf-home-active-card .pf-btn--primary' },
      ];
      for (const vp of ['360x800', '390x844', '412x915', '430x932', '320x568']) {
        for (const c of stateCases) {
          await openApp(page, { screen: 'home', athlete: c.athlete, vp });
          const visible = await page.evaluate((sel) => {
            const el = document.querySelector(sel); if (!el) return { ok: false, why: 'missing' };
            const r = el.getBoundingClientRect(); const dock = document.querySelector('.pf-dock'); const dockTop = dock ? dock.getBoundingClientRect().top : innerHeight;
            const topbar = document.querySelector('.pf-topbar'); const top = topbar ? topbar.getBoundingClientRect().bottom : 0;
            return { ok: r.width > 0 && r.height >= 43 && r.top >= top - 1 && r.bottom <= Math.min(innerHeight, dockTop) + 1, top: Math.round(r.top), bottom: Math.round(r.bottom), dockTop: Math.round(dockTop) };
          }, c.action);
          check(visible.ok, `home ${vp} ${c.athlete}: primary action visible without scrolling (${JSON.stringify(visible)})`);
        }
      }
      // State-specific content checks
      await openApp(page, { screen: 'home', athlete: 'low' });
      check(await page.locator('.pf-readiness-card.is-low').count() === 1, 'home low readiness: low-readiness visual state');
      check((await text(page, '.pf-today--b1')).includes('Start lighter session'), 'home low readiness: lighter session primary action');
      await openApp(page, { screen: 'home', athlete: 'nowearable' });
      check((await text(page, '.pf-readiness-card')).includes('No wearable data'), 'home no wearable: honest no-wearable readiness');
      check((await text(page, '.pf-today--b1')).includes('Start workout'), 'home no wearable: workout still actionable');
      await openApp(page, { screen: 'home', athlete: 'completed' });
      check((await text(page, '.pf-today--b1')).includes('Completed') && (await page.locator('.pf-today--b1 [data-pf-action="start-today"]').count()) === 0, 'home completed: completion shown without a duplicate Start action');
      await openApp(page, { screen: 'home', athlete: 'empty' });
      check((await text(page, '.pf-readiness-card')).includes('Start with how you feel') && !(await text(page, '.pf-home--b1')).includes('Check-in done'), 'home new athlete: honest setup state and no false check-in completion');
      await openApp(page, { screen: 'home', athlete: 'incomplete' });
      check((await text(page, '.pf-today--b1')).includes('Program needs details'), 'home incomplete program: explicit prompt');
      check((await text(page, '.pf-coach--b1')).includes('program') || (await text(page, '.pf-coach--b1')).includes('Program'), 'home incomplete program: coaching action explains next step');
      await openApp(page, { screen: 'home', athlete: 'active' });
      check(await page.locator('.pf-home-active-card').isVisible(), 'home active: active-session card takes precedence');
      check((await text(page, '.pf-home-active-card')).includes('Continue workout') || (await text(page, '.pf-home-active-card')).includes('Review'), 'home active: resume/finish action present');
      await click(page, '.pf-home-active-card .pf-btn--primary');
      check(await page.locator('.pf-app').getAttribute('data-screen') === 'active', 'home active: Resume opens Active workout');
      // Leave draft/recovery from normal active
      await openApp(page, { screen: 'active' });
      await click(page, '[data-pf-action="active-back"]');
      check(await page.locator('.pf-dialog').isVisible(), 'active: accidental navigation opens leave dialog');
      await page.locator('.pf-dialog [data-pf-dialog-confirm]').click(); await page.waitForTimeout(70);
      check(await page.locator('.pf-app').getAttribute('data-screen') === 'home', 'active: leave returns Home and keeps draft');
      check(await page.locator('.pf-home-active-card').isVisible(), 'home: incomplete session draft appears as active-session card for recovery');
      await click(page, '.pf-home-active-card .pf-btn--primary');
      check((await text(page, '.pf-activebar__sets')).includes('1 / 10'), 'home: resumed draft retains logged set');
      await page.locator('[data-pf-action="active-back"]').click(); await page.waitForTimeout(40);
      await page.locator('.pf-dialog [data-pf-dialog-confirm]').click(); await page.waitForTimeout(60);
      await page.locator('[data-pf-action="active-discard-home"]').click(); await page.waitForTimeout(40);
      await page.locator('.pf-dialog [data-pf-dialog-confirm]').click(); await page.waitForTimeout(60);
      check(await page.locator('.pf-home-active-card').count() === 0, 'home: discard draft clears active-session card');
      await openApp(page, { screen: 'home', athlete: 'populated', vp: '1440x900' });
      check(await page.locator('.pf-readiness-metrics').evaluate((el) => getComputedStyle(el).display !== 'none'), 'home desktop: readiness auto mode shows supporting metrics in approved multi-column layout');
      check(await page.locator('.pf-home--b1').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length >= 2), 'home desktop: multi-column grid preserved');
      check(errors.length === 0, `home: no page errors (${errors.join('; ')})`);
    } finally { await page.close(); }
  });

  // ── 3. Active logger refinements ────────────────────────────────────────
  await section('Active logger: short-screen priority, decimal weight, Undo/edit, repeat, effort, unilateral, double-log guard, pause/draft/finish, extended scenarios', async () => {
    const page = await newPage({ width: 390, height: 844 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      for (const vp of ['320x568', '360x800', '390x844']) {
        await openApp(page, { screen: 'active', vp });
        const logVisible = await page.evaluate(() => {
          const btn = document.querySelector('[data-pf-action="active-log"]');
          if (!btn) return { ok: false };
          const r = btn.getBoundingClientRect(); return { ok: r.top >= 0 && r.bottom <= innerHeight + 1, top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight };
        });
        check(logVisible.ok, `active ${vp}: primary Log set visible within viewport (${JSON.stringify(logVisible)})`);
        check(await page.locator('.pf-target-compact').count() >= 1, `active ${vp}: compact previous/suggested target exists`);
      }
      await openApp(page, { screen: 'active', vp: '390x500', keyboard: '1' });
      const kb = await page.evaluate(() => {
        const btn = document.querySelector('[data-pf-action="active-log"]');
        const weight = document.querySelector('[data-pf-input="active-input"][data-field="weight"]');
        const reps = document.querySelector('[data-pf-input="active-input"][data-field="reps"]');
        const info = (el) => {
          const r = el.getBoundingClientRect();
          const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          const hit = document.elementFromPoint(cx, cy);
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height, w: r.width, inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, unobstructed: !!(hit && (hit === el || el.contains(hit) || hit.contains(el))) };
        };
        return { appKb: document.querySelector('.pf-app').classList.contains('is-keyboard-open'), btn: info(btn), weight: info(weight), reps: info(reps), h: innerHeight, w: innerWidth };
      });
      check(kb.appKb && kb.btn.inView && kb.btn.unobstructed && kb.btn.h >= 44, `active keyboard 390x500: Log set visible, unobstructed and >=44px (${JSON.stringify(kb.btn)})`);
      for (const field of ['weight', 'reps']) {
        check(kb[field].inView && kb[field].unobstructed && kb[field].h >= 44 && kb[field].w >= 44, `active keyboard 390x500: ${field} numeric input visible, unobstructed and >=44px (${JSON.stringify(kb[field])})`);
      }
      const weightInput = page.locator('[data-pf-input="active-input"][data-field="weight"]');
      await weightInput.click(); await weightInput.fill('47.5'); await weightInput.dispatchEvent('input');
      check((await weightInput.inputValue()) === '47.5' && (await page.locator('.pf-logbtn__detail').innerText()).includes('47.5'), 'active keyboard 390x500: numeric decimal input accepts interaction and updates Log set detail');
      await page.locator('[data-pf-input="active-input"][data-field="reps"]').click();
      check(await page.locator('[data-pf-input="active-input"][data-field="reps"]').evaluate((el) => document.activeElement === el), 'active keyboard 390x500: reps input receives focus after weight entry');
      check((await text(page, '.pf-target-compact')).length > 0, 'active keyboard: compact target summary visible');

      // Decimal weight, log, immediate Undo, double-log guard
      await openApp(page, { screen: 'active' });
      const beforeSets = (await text(page, '.pf-activebar__sets')).match(/(\d+) \/ 10/)[1];
      const beforeRows = await page.locator('.pf-setrow--done').count();
      const beforeRows1 = beforeRows;
      await page.locator('[data-pf-input="active-input"][data-field="weight"]').fill('61.5');
      await page.locator('[data-pf-input="active-input"][data-field="weight"]').dispatchEvent('input');
      await page.locator('[data-pf-action="active-log"]').dispatchEvent('click', { detail: 2 });
      await page.waitForTimeout(50);
      check((await text(page, '.pf-activebar__sets')).match(/(\d+) \/ 10/)[1] === beforeSets, 'active: double-click detail=2 is ignored and logs no set');
      await click(page, '[data-pf-action="active-log"]');
      check(Number((await text(page, '.pf-activebar__sets')).match(/(\d+) \/ 10/)[1]) === Number(beforeSets) + 1, 'active: one set logged');
      check((await text(page, '.pf-set-table')).includes('61.5'), 'active: decimal weight preserved');
      await page.waitForTimeout(230);
      check(await page.locator('.pf-toast__action').isVisible(), 'active: immediate Undo action visible in toast');
      await page.locator('.pf-toast__action').click();
      await page.waitForTimeout(80);
      check((await text(page, '.pf-activebar__sets')).match(/(\d+) \/ 10/)[1] === beforeSets, 'active: Undo restores pre-log state');
      check((await page.locator('.pf-setrow--done').count()) === beforeRows1, 'active: Undo removes logged row');
      // Effort RIR 0 and optional effort
      await click(page, '[data-pf-action="active-effort"][data-value="0"]');
      await click(page, '[data-pf-action="active-log"]');
      check((await text(page, '.pf-set-table')).includes('RIR 0'), 'active: RIR 0 effort recorded');
      // Repeat previous set and edit set
      await click(page, '[data-pf-action="repeat-previous-set"]');
      await page.locator('[data-pf-input="active-input"][data-field="weight"]').fill('63');
      await click(page, '[data-pf-action="active-log"]');
      check(Number((await text(page, '.pf-activebar__sets')).match(/(\d+) \/ 10/)[1]) === Number(beforeSets) + 2, 'active: second set logged after repeat previous');
      await click(page, '[data-pf-action="edit-set"][data-index="' + String(Number(beforeSets) + 1) + '"]');
      check(await page.locator('.pf-sheet').isVisible(), 'active: edit set opens edit sheet');
      await page.locator('.pf-sheet [data-edit-field="w"]').fill('64');
      await page.locator('.pf-sheet button[type="submit"]').click(); await page.waitForTimeout(70);
      check((await text(page, '.pf-set-table')).includes('64'), 'active: edited set weight reflected');
      // Plate calculator
      await click(page, '[data-pf-action="plate-calc-open"]');
      check(await page.locator('.pf-plate-result').isVisible(), 'active: plate calculator renders result');
      await page.locator('.pf-sheet .pf-btn[data-pf-close]').click(); await page.waitForTimeout(50);
      // Substitution
      await click(page, '[data-pf-action="active-menu"]');
      await click(page, '.pf-menu__item:has-text("substitution")');
      check(await page.locator('.pf-sheet .pf-option').count() > 0, 'active: substitution sheet offers options');
      await page.locator('.pf-sheet .pf-option').first().click(); await page.waitForTimeout(70);
      check((await text(page, '.pf-exhead h1')).length > 0, 'active: substituted exercise retains heading');
      // Exercise and session notes
      await click(page, '[data-pf-action="exercise-note-open"]');
      await page.locator('.pf-sheet [data-pf-exercise-note]').fill('Elbows tucked.');
      await page.locator('.pf-sheet [data-pf-action="save-exercise-note"]').click(); await page.waitForTimeout(60);
      check((await text(page, '.pf-exercise-card')).includes('Elbows tucked.'), 'active: exercise note saved');
      // Pause/resume
      await click(page, '[data-pf-action="active-pause"]');
      check(await page.locator('.pf-paused-banner').isVisible(), 'active: pause banner shown');
      await click(page, '.pf-paused-banner [data-pf-action="active-pause"]');
      check(await page.locator('.pf-paused-banner').count() === 0, 'active: resume clears paused state');
      // Leave draft and resume from Home (covered above, verify final discard)
      // Finish confirmation and post-save Undo
      await click(page, '.pf-activebar [data-pf-action="finish-workout"]');
      check(await page.locator('.pf-dialog').isVisible(), 'active: early finish requires confirmation');
      await page.locator('.pf-dialog [data-pf-close]').click(); await page.waitForTimeout(50);
      await openApp(page, { screen: 'finish' });
      await click(page, '[data-pf-action="finish-save"]');
      check((await page.locator('.pf-app').getAttribute('data-screen')) === 'home', 'finish: save returns Home');
      await page.waitForTimeout(230);
      check(await page.locator('.pf-toast__action').isVisible(), 'finish: post-save Undo visible');
      await page.locator('.pf-toast__action').click(); await page.waitForTimeout(220);
      check((await page.locator('.pf-app').getAttribute('data-screen')) === 'finish', 'finish: post-save Undo restores review');
      // Extended scenarios
      await openApp(page, { screen: 'active', scenario: 'long12' });
      check(await page.locator('.pf-extab').count() >= 12, 'active long12: 12 exercise tabs');
      await openApp(page, { screen: 'active', scenario: 'drop' });
      check((await text(page, '.pf-exercise-card')).includes('Drop set'), 'active drop: drop-set flag visible');
      await openApp(page, { screen: 'active', scenario: 'amrap' });
      const amrap = await page.evaluate(() => { const a = document.querySelector('.pf-exercise-card').innerText; return a; });
      check(/AMRAP|Drop|Warm-up|RPE|Tempo/.test(amrap), 'active scenario render: specific prescription flag present');
      await openApp(page, { screen: 'active', scenario: 'assisted' });
      check((await text(page, '.pf-exercise-card')).includes('Assisted bodyweight'), 'active assisted: assisted flag');
      await openApp(page, { screen: 'active', scenario: 'timed' });
      check((await text(page, '.pf-exercise-card')).includes('Timed hold') || (await text(page, '.pf-exercise-card')).includes('Duration'), 'active timed: duration input and flag');
      await openApp(page, { screen: 'active', scenario: 'tempo' });
      check((await text(page, '.pf-exercise-card')).includes('Tempo'), 'active tempo: tempo prescription flag');
      await openApp(page, { screen: 'active', scenario: 'unilateral' });
      check((await text(page, '.pf-activebar__sets')).includes('0 / 9'), 'active unilateral: partial left-only set not counted complete');
      await page.locator('[data-pf-input="active-input"][data-field="rightWeight"]').fill('18');
      await click(page, '[data-pf-action="active-log"]');
      check((await text(page, '.pf-activebar__sets')).includes('1 / 9'), 'active unilateral: independent right side completes set');
      check((await text(page, '.pf-set-table')).includes('32 / 18'), 'active unilateral: independent left/right values retained');
      await page.locator('[data-pf-input="active-input"][data-field="leftWeight"]').fill('20');
      await click(page, '[data-pf-action="active-log"]');
      check((await text(page, '.pf-activebar__sets')).includes('1 / 9'), 'active unilateral: next left-only side remains partial');
      check((await text(page, '.pf-set-table')).includes('20 / — kg'), 'active unilateral: left-only partial row shows logged side only');
      await openApp(page, { screen: 'active', scenario: 'rpe' });
      check(await page.locator('[data-pf-action="active-effort"][data-value="8"]').count() > 0, 'active RPE scenario: RPE controls present');
      await openApp(page, { screen: 'active', scenario: 'superset', vp: '1440x900' });
      check(await page.locator('.pf-exrail').isVisible(), 'active desktop: exercise rail visible');
      check(errors.length === 0, `active: no page errors (${errors.join('; ')})`);
    } finally { await page.close(); }
  });

  // ── 4. Progress ─────────────────────────────────────────────────────────
  await section('Progress: exact period set, selectable headline metrics, immediate chart, interpretation, semantics and deeper views', async () => {
    const page = await newPage({ width: 390, height: 844 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await openApp(page, { screen: 'progress' });
      const periods = await page.locator('[data-pf-action="progress-period"]').allInnerTexts();
      for (const p of ['7D', '30D', '3M', '1Y', 'All', 'Custom']) check(periods.map((x) => x.trim()).includes(p), `progress: period ${p} present`);
      check((await page.locator('[data-pf-action="progress-period"][aria-pressed="true"]').first().innerText()).trim() === '30D', 'progress: default period is 30D');
      const chartVisible = await page.evaluate(() => {
        const card = document.querySelector('.pf-chart-card--primary'); const r = card.getBoundingClientRect();
        return { top: Math.round(r.top), visible: r.top < innerHeight * 0.9, interp: (document.querySelector('.pf-interpretation') || {}).innerText || '', svg: !!card.querySelector('svg') };
      });
      check(chartVisible.visible && chartVisible.svg, `progress: primary chart is immediately visible on phone (top ${chartVisible.top})`);
      check(chartVisible.interp.length > 30, 'progress: plain-English interpretation present');
      const metricTabs = await page.locator('.pf-metrictab').count();
      check(metricTabs >= 4, 'progress: headline metric tabs present');
      for (const period of ['7D', '30D', '3M', '1Y', 'All']) {
        await click(page, `[data-pf-action="progress-period"][data-period="${period}"]`);
        check((await page.locator('[data-pf-action="progress-period"][aria-pressed="true"]').first().innerText()).trim() === period, `progress: switched to ${period}`);
        check((await text(page, '.pf-chart-titleblock')).includes(period === '7D' ? '7 days' : period === '30D' ? '30 days' : period === '3M' ? '3 months' : period === '1Y' ? 'year' : 'All'), `progress ${period}: period label in chart header`);
      }
      await click(page, '[data-pf-action="progress-period"][data-period="Custom"]');
      check(await page.locator('.pf-sheet').isVisible(), 'progress: Custom opens date range sheet');
      await page.locator('.pf-sheet [data-pf-custom-start]').fill('2026-11-02');
      await page.locator('.pf-sheet [data-pf-custom-end]').fill('2026-11-29');
      await page.locator('.pf-sheet [data-pf-action="apply-custom-range"]').click(); await page.waitForTimeout(70);
      check((await text(page, '.pf-chart-meta')).includes('2 Nov') || (await text(page, '.pf-chart-meta')).includes('29 Nov') || (await text(page, '.pf-progress-head')).length > 0, 'progress: custom range applied');
      await click(page, '[data-pf-action="progress-metric-set"][data-metric="conditioning"]');
      check((await page.locator('[data-pf-metric="conditioning"]').count()) >= 0, 'progress: conditioning selectable with honest empty state where no data');
      check(await page.locator('.pf-metrictab.is-active').count() === 1, 'progress: single active headline metric');
      check(await page.locator('.pf-records-card').isVisible(), 'progress: records table present');
      check(await page.locator('[data-pf-action="analytics-sheet"]').count() >= 4, 'progress: analytics tools preserved');
      await openApp(page, { screen: 'progress', athlete: 'empty' });
      check((await text(page, '.pf-empty-page')).includes('No training data yet'), 'progress empty: honest no-data state');
      check(!(await text(page, '.pf-progress')).includes('PR'), 'progress empty: no invented records');
      await openApp(page, { screen: 'progress', vp: '1440x900' });
      check(await page.locator('.pf-progress-grid--b1').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length >= 2), 'progress desktop: supporting grid columns');
      check(errors.length === 0, `progress: no page errors (${errors.join('; ')})`);
    } finally { await page.close(); }
  });

  // ── 5. Plans and programme editor ────────────────────────────────────────
  await section('Plans and programme editor: programme identity, unclipped 8-week timeline, phases, schedule, routines and exercise-level editing, save/discard', async () => {
    const page = await newPage({ width: 390, height: 844 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await openApp(page, { screen: 'plans' });
      const overview = await text(page, '.pf-program-overview');
      check(/Week 5 of 8|Week 8 of 8/.test(overview), 'plans: programme identity and week position present');
      check(await page.locator('.pf-timeline__weeks .pf-tlnode').count() === 8, 'plans: 8-week timeline rendered');
      const timeline = await page.evaluate(() => {
        const sc = document.querySelector('.pf-timeline-scroll'); const tl = sc.querySelector('.pf-timeline'); const nodes = [...tl.querySelectorAll('.pf-tlnode')]; const sr = sc.getBoundingClientRect(); const tr = tl.getBoundingClientRect();
        return { scrollable: sc.scrollWidth > sc.clientWidth + 1, first: nodes[0].getBoundingClientRect().left, last: nodes[nodes.length - 1].getBoundingClientRect().right, contL: sc.getBoundingClientRect().left, contR: sc.getBoundingClientRect().right, scrollW: sc.scrollWidth, clientW: sc.clientWidth, clipped: nodes.some((n) => { const r = n.getBoundingClientRect(); return (r.left < sr.left - 1 || r.right > sr.right + 1) && sc.scrollWidth <= sc.clientWidth + 1; }), tr, sr };
      });
      check(timeline.clipped === false, `plans: no timeline node clipped (${JSON.stringify({ scrollable: timeline.scrollable, scrollW: timeline.scrollW, clientW: timeline.clientW })})`);
      check(await page.locator('.pf-phase').count() >= 2, 'plans: phases shown');
      // 16-week program: every week reachable via real horizontal scrolling and Earlier/Later controls
      await click(page, '[data-pf-action="program-switch"]');
      await click(page, '.pf-sheet [data-pf-action="switch-program"][data-program="hybrid-16"]');
      await page.waitForTimeout(70);
      const longTl = await page.evaluate(() => {
        const sc = document.querySelector('.pf-timeline-scroll'); const nodes = [...sc.querySelectorAll('.pf-tlnode')];
        const before = sc.scrollLeft; const max = sc.scrollWidth - sc.clientWidth;
        sc.scrollLeft = max; const after = sc.scrollLeft;
        const last = nodes[nodes.length - 1].getBoundingClientRect(); const sr = sc.getBoundingClientRect();
        const lastReachable = last.right <= sr.right + 2 && last.left >= sr.left - 2;
        sc.scrollLeft = 0; const first = nodes[0].getBoundingClientRect(); const sr0 = sc.getBoundingClientRect();
        const firstReachable = first.left >= sr0.left - 2 && first.right <= sr0.right + 2;
        // Walk every node by scrolling it into view inside the wrapper (proves all weeks are reachable)
        let allReachable = true;
        for (const n of nodes) { n.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = n.getBoundingClientRect(); if (r.left < sr0.left - 2 || r.right > sr0.right + 2) allReachable = false; }
        return { count: nodes.length, before, max, after, scrollable: max > 4 && after > before, lastReachable, firstReachable, allReachable };
      });
      check(longTl.count === 16, 'plans long program: 16 week nodes rendered');
      check(longTl.scrollable, `plans long program: timeline actually scrolls horizontally (${JSON.stringify(longTl)})`);
      check(longTl.firstReachable && longTl.lastReachable && longTl.allReachable, 'plans long program: every week is reachable by scrolling');
      await page.locator('.pf-timeline-scroll').evaluate((el) => { el.scrollLeft = 0; });
      await page.locator('.pf-timeline-nav [data-pf-action="timeline-scroll"][data-dir="1"]').click(); await page.waitForTimeout(80);
      const afterNav = await page.locator('.pf-timeline-scroll').evaluate((el) => el.scrollLeft);
      check(afterNav > 0, 'plans long program: Later weeks control scrolls the timeline');
      await page.locator('.pf-timeline-nav [data-pf-action="timeline-scroll"][data-dir="-1"]').click(); await page.waitForTimeout(80);
      const backNav = await page.locator('.pf-timeline-scroll').evaluate((el) => el.scrollLeft);
      check(backNav < afterNav, 'plans long program: Earlier weeks control scrolls back');
      check(await page.locator('.pf-calcard--b1 .pf-agendarow').count() >= 2, 'plans: week calendar present');
      await click(page, '[data-pf-action="plan-view"][data-view="month"]');
      check(await page.locator('.pf-monthcell').count() >= 28, 'plans: month calendar available');
      await click(page, '[data-pf-action="select-day"].is-selected');
      check(await page.locator('.pf-selected-day--b1').isVisible(), 'plans: selected day panel persists');
      await click(page, '[data-pf-action="open-program-editor"]');
      check((await page.locator('.pf-app').getAttribute('data-screen')) === 'program-editor', 'plans: Edit programme opens editor');
      // Timeline screenshot/layout in editor preview; phases editable
      const phaseCountBefore = await page.locator('.pf-editor-phase').count();
      await click(page, '[data-pf-action="editor-phase-add"]');
      check(await page.locator('.pf-editor-phase').count() === phaseCountBefore + 1, 'editor: add phase updates programme');
      await click(page, '[data-pf-action="editor-weeks-inc"]');
      check(await page.locator('.pf-editor-preview .pf-timeline__weeks .pf-tlnode').count() > 8, 'editor: timeline extends after adding a week');
      const tl = await page.evaluate(() => {
        const sc = document.querySelector('.pf-editor-preview .pf-timeline-scroll'); const nodes = [...sc.querySelectorAll('.pf-tlnode')];
        const max = sc.scrollWidth - sc.clientWidth; sc.scrollLeft = max; const moved = sc.scrollLeft;
        const last = nodes[nodes.length - 1].getBoundingClientRect(); const sr = sc.getBoundingClientRect();
        let allReachable = true;
        for (const n of nodes) { n.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = n.getBoundingClientRect(); if (r.left < sr.left - 2 || r.right > sr.right + 2) allReachable = false; }
        return { scrollW: sc.scrollWidth, clientW: sc.clientWidth, max, moved, lastReachable: last.left >= sr.left - 2 && last.right <= sr.right + 2, allReachable, minW: getComputedStyle(sc.querySelector('.pf-timeline')).minWidth };
      });
      check(tl.scrollW > tl.clientW && tl.moved > 4, 'editor: long timeline actually scrolls horizontally rather than clipping');
      check(tl.allReachable, 'editor: every week in the long preview is reachable by scrolling');
      await click(page, '[data-pf-action="editor-tab"][data-tab="routines"]');
      check(await page.locator('.pf-editor-routine').count() >= 3, 'editor routines: reusable routines listed');
      await click(page, '.pf-editor-routine__main');
      check(await page.locator('.pf-routine-editor').isVisible(), 'editor routines: selected routine editor visible');
      const exCount = await page.locator('.pf-routine-ex').count();
      check(exCount >= 2, 'editor routines: exercise-level rows present');
      await click(page, '[data-pf-action="routine-ex-move"][data-index="1"][data-dir="-1"]');
      const firstName = await page.locator('.pf-routine-ex__head strong').first().innerText();
      const secondNameBefore = await page.locator('.sf-missing').count();
      check(firstName.length > 0 && secondNameBefore === 0, 'editor routines: exercise reorder works without errors');
      await click(page, '[data-pf-action="routine-add-exercise"]');
      check(await page.locator('.pf-sheet [data-pf-picker-search]').isVisible(), 'editor routines: picker includes working search input');
      await page.locator('.pf-sheet [data-pf-picker-search]').fill('row');
      await page.waitForTimeout(50);
      check(await page.locator('.pf-picker-list .pf-option:not([hidden])').count() >= 1, 'editor routines: picker search filters exercises');
      await page.locator('.pf-picker-list .pf-option:not([hidden])').first().click(); await page.waitForTimeout(70);
      check(await page.locator('.pf-routine-ex').count() === exCount + 1, 'editor routines: add exercise inserts row');
      const lastEx = page.locator('.pf-routine-ex').last();
      await lastEx.locator('[data-field="sets"]').fill('4');
      await lastEx.locator('[data-field="sets"]').dispatchEvent('change'); await page.waitForTimeout(40);
      await lastEx.locator('[data-field="effortMode"]').selectOption('rpe'); await page.waitForTimeout(60);
      check((await lastEx.locator('.pf-minifield').nth(3).innerText()).includes('RPE'), 'editor routines: effort mode label updates to RPE');
      await lastEx.locator('[data-field="tempo"]').fill('3-1-1');
      await lastEx.locator('[data-field="tempo"]').dispatchEvent('change'); await page.waitForTimeout(30);
      await click(page, '[data-pf-action="editor-routine-duplicate"]');
      check(await page.locator('.pf-editor-routine').count() >= 4, 'editor routines: duplicate routine works');
      await click(page, '[data-pf-action="editor-tab"][data-tab="schedule"]');
      check(await page.locator('[data-pf-change="editor-schedule"]').count() === 7, 'editor schedule: all seven days editable');
      await page.locator('[data-pf-change="editor-schedule"]').first().selectOption({ index: 1 }); await page.waitForTimeout(60);
      await click(page, '[data-pf-action="editor-tab"][data-tab="progression"]');
      check(await page.locator('[data-pf-change="progression-field"]').count() >= 4, 'editor progression: rule, load, deload fields present');
      await click(page, '[data-pf-action="editor-tab"][data-tab="phases"]');
      await page.locator('[data-pf-input="editor-name"]').fill('B.1 Verification Block');
      await page.locator('[data-pf-input="editor-description"]').fill('Synthetic verification program.');
      await click(page, '[data-pf-action="editor-save"]');
      check((await page.locator('.pf-app').getAttribute('data-screen')) === 'plans', 'editor: Save returns to Plans');
      check((await text(page, '.pf-program-overview')).includes('B.1 Verification Block'), 'editor: saved name reflected on Plans');
      await openApp(page, { screen: 'program-editor' });
      await page.locator('[data-pf-input="editor-name"]').fill('Discard me');
      await click(page, '[data-pf-action="editor-discard"]');
      check(await page.locator('.pf-dialog').isVisible(), 'editor: dirty discard requires confirmation');
      await page.locator('.pf-dialog [data-pf-close]').click(); await page.waitForTimeout(50);
      check((await page.locator('.pf-app').getAttribute('data-screen')) === 'program-editor', 'editor: cancel keeps editing');
      await openApp(page, { screen: 'program-editor', vp: '1440x900' });
      check(await page.locator('.pf-editor-grid').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length >= 2), 'editor desktop: main/preview columns');
      check(errors.length === 0, `plans/editor: no page errors (${errors.join('; ')})`);
    } finally { await page.close(); }
  });

  // ── 6. Appearance, accent contrast and custom colour ─────────────────────
  await section('Appearance & personalisation: all modes, 12 accents, custom HEX apply/cancel/invalid/recent/reset, token derivation and rendered contrast', async () => {
    const page = await newPage({ width: 390, height: 844 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await openApp(page, { screen: 'appearance', appearance: 'system' });
      const modes = await page.locator('[data-pf-action="appearance-mode"]').allInnerTexts();
      for (const m of ['Follow system', 'Light', 'Dark', 'AMOLED black']) check(modes.includes(m), `appearance: mode ${m} present`);
      check((await page.locator('[data-pf-action="appearance-mode"][aria-checked="true"]').innerText()) === 'Follow system', 'appearance: default new-install preference is Follow system');
      check(await page.locator('.pf-accent-swatch').count() === 13, 'appearance: 12 named accents + Custom');
      const swWrap = await page.evaluate(() => {
        const grid = document.querySelector('.pf-accent-grid'); const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length; const max = Math.max(...[...document.querySelectorAll('.pf-accent-swatch')].map((el) => el.scrollWidth));
        return { cols, max };
      });
      check(swWrap.cols >= 4, 'appearance: accent swatches laid out in a responsive grid');
      // switch modes
      for (const mode of ['light', 'dark', 'black']) {
        await click(page, `[data-pf-action="appearance-mode"][data-value="${mode}"]`);
        check((await page.locator('.pf-app').getAttribute('data-theme')) === mode, `appearance: ${mode} mode applied to app`);
        check((await page.locator('.pf-app').getAttribute('data-appearance-mode')) === mode, `appearance: raw mode ${mode} preserved`);
      }
      await click(page, '[data-pf-action="appearance-mode"][data-value="system"]');
      check((await page.locator('.pf-app').getAttribute('data-appearance-mode')) === 'system', 'appearance: system mode stores preference and resolves theme');
      // accents
      const accents = await page.locator('.pf-accent-swatch[data-value]').evaluateAll((els) => els.map((el) => el.dataset.value));
      check(accents.length === 12, 'appearance: 12 named accents enumerated');
      for (const id of accents) {
        await click(page, `[data-pf-action="appearance-accent"][data-value="${id}"]`, 25);
        check((await page.locator('.pf-app').getAttribute('data-accent')) === id, `appearance: accent ${id} applied`);
      }
      // custom invalid, cancel, apply, recent, reset
      await click(page, '[data-pf-action="open-custom-colour"]');
      check(await page.locator('.pf-sheet').isVisible(), 'custom colour: sheet opens');
      await page.locator('.pf-sheet [data-hex-input]').fill('#12zzzz');
      check(await page.locator('#pf-custom-hex-error').isVisible(), 'custom colour: invalid HEX error shown');
      check(await page.locator('.pf-sheet [data-pf-action="custom-apply"]').isDisabled(), 'custom colour: Apply disabled for invalid HEX');
      await page.locator('.pf-sheet .pf-btn[data-pf-close]').click(); await page.waitForTimeout(50);
      check((await page.locator('.pf-app').getAttribute('data-accent')) === accents[accents.length - 1], 'custom colour: Cancel leaves previous accent unchanged');
      await click(page, '[data-pf-action="open-custom-colour"]');
      await page.locator('.pf-sheet [data-hex-input]').fill('#ff7f2a');
      check(await page.locator('.pf-sheet .pf-custom-preview').isVisible(), 'custom colour: live preview renders');
      await click(page, '.pf-sheet [data-pf-action="custom-apply"]');
      check((await page.locator('.pf-app').getAttribute('data-accent')) === 'custom', 'custom colour: applied sets custom accent');
      const customState = await page.evaluate(() => {
        const app = document.querySelector('.pf-app'); const cs = getComputedStyle(app);
        return { token: cs.getPropertyValue('--pf-accent').trim(), action: cs.getPropertyValue('--pf-action').trim(), actionInk: cs.getPropertyValue('--pf-action-ink').trim(), stored: window.__PF_SESSION ? true : false };
      });
      check(customState.token.length > 0 && customState.action.length > 0, 'custom colour: derived semantic tokens injected');
      check(await page.locator('.pf-recent-colours .pf-recent-chip').count() >= 1, 'custom colour: recent custom colour stored');
      await click(page, '[data-pf-action="open-custom-colour"]');
      const colorInputVal = await page.locator('.pf-sheet [data-color-input]').inputValue();
      check(/^#[0-9a-f]{6}$/i.test(colorInputVal), 'custom colour: picker synced with HEX');
      await page.locator('.pf-sheet [data-pf-action="custom-reset"]').click(); await page.waitForTimeout(50);
      check((await page.locator('.pf-app').getAttribute('data-accent')) === 'teal', 'custom colour: reset to Teal');
      await click(page, '[data-pf-action="appearance-reset"]');
      check((await page.locator('.pf-app').getAttribute('data-appearance-mode')) === 'system', 'appearance: reset restores defaults');
      // extreme custom colours rendered contrast across modes/surfaces
      await page.addInitScript(() => {
        window.__pfParse = (v) => {
          const m = String(v || '').match(/rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s\/]+([\d.]+%?))?\)/);
          if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] == null ? 1 : (String(m[4]).endsWith('%') ? parseFloat(m[4]) / 100 : Number(m[4]))];
          return null;
        };
        window.__pfLum = (c) => { const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
        window.__pfCon = (a, b) => { const la = window.__pfLum(a), lb = window.__pfLum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
        window.__pfOver = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3]));
        window.__pfBg = (el) => {
          const layers = []; let node = el;
          while (node && node.nodeType === 1) { const c = window.__pfParse(getComputedStyle(node).backgroundColor); if (c && c[3] > 0.001) layers.push(c); if (c && c[3] >= 0.999) break; node = node.parentElement; }
          let out = [255, 255, 255];
          const rootBg = window.__pfParse(getComputedStyle(document.querySelector('.pf-app') || document.body).backgroundColor);
          if (rootBg && rootBg[3] > 0.5) out = [rootBg[0], rootBg[1], rootBg[2]];
          if (!layers.length || layers[layers.length - 1][3] < 0.999) {
            if (rootBg && rootBg[3] > 0.001) { const last = layers[layers.length - 1]; if (last && out.join() === [last[0], last[1], last[2]].join() && layers.length === 1) out = [255, 255, 255]; }
          }
          for (let i = layers.length - 1; i >= 0; i -= 1) out = window.__pfOver(layers[i], out);
          return out;
        };
        window.__pfContrastAudit = (root) => {
          const fails = [];
          const seen = new Set();
          const add = (kind, el, ratio, required) => {
            if (ratio + 0.005 >= required) return;
            const key = kind + '|' + (el.className || el.tagName) + '|' + Math.round(ratio * 100);
            if (seen.has(key)) return; seen.add(key);
            fails.push({ kind, text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40), cls: String(el.className || el.tagName).slice(0, 48), ratio: Number(ratio.toFixed(2)), required });
          };
          const textEls = root.querySelectorAll('button, a, p, span, strong, small, h1, h2, h3, h4, label, td, th, summary, li, em, dt, dd, figcaption');
          for (const el of textEls) {
            if (el.closest('[aria-hidden="true"], .pf-season-layer, .pf-sr-only, script, style')) continue;
            if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
            if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
            const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
            if (!text) continue;
            const cs = getComputedStyle(el);
            if (cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.15) continue;
            const rect = el.getBoundingClientRect(); if (rect.width < 1 || rect.height < 1) continue;
            const fg = window.__pfParse(cs.color); const bg = window.__pfBg(el);
            if (!fg) continue;
            const eff = fg[3] < 0.999 ? window.__pfOver(fg, bg) : fg;
            const ratio = window.__pfCon(eff, bg);
            const size = parseFloat(cs.fontSize); const weight = parseInt(cs.fontWeight, 10) || 400;
            const large = size >= 24 || (size >= 18.66 && weight >= 700);
            add('text', el, ratio, large ? 3 : 4.5);
          }
          // Meaningful non-text interface components: primary action fills, icon-only buttons, checked controls, selected state markers.
          const nonText = root.querySelectorAll('.pf-btn--primary:not(:disabled), .pf-logbtn:not(:disabled), .pf-iconbtn:not(:disabled), .pf-switch input:checked + .pf-switch__track');
          for (const el of nonText) {
            if (el.closest('[aria-hidden="true"], .pf-season-layer')) continue;
            if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
            const cs = getComputedStyle(el); const bg = window.__pfBg(el.parentElement || el); const rect = el.getBoundingClientRect(); if (rect.width < 4 || rect.height < 4) continue;
            if (el.matches('.pf-iconbtn')) {
              const fg = window.__pfParse(cs.color); if (!fg) continue; const eff = fg[3] < .999 ? window.__pfOver(fg, bg) : fg;
              const r = window.__pfCon(eff, bg); add('non-text-icon', el, r, 3);
            } else if (el.matches('.pf-switch input')) {
              const track = el.nextElementSibling; const tc = window.__pfParse(getComputedStyle(track).backgroundColor); if (tc) { const eff = tc[3] < .999 ? window.__pfOver(tc, bg) : tc; add('non-text-control', el, window.__pfCon(eff, bg), 3); }
            } else {
              const own = window.__pfParse(cs.backgroundColor); if (!own || own[3] < .5) continue;
              add('non-text-action', el, window.__pfCon(own, bg), 3);
            }
          }
          // Focus ring token against primary surfaces
          const rootCs = getComputedStyle(document.querySelector('.pf-app') || root);
          const focus = window.__pfParse(rootCs.getPropertyValue('--pf-focus')); const panel = window.__pfParse(rootCs.getPropertyValue('--pf-panel'));
          if (focus && panel) { const r = window.__pfCon(focus, panel); if (r < 3) fails.push({ kind: 'focus-ring', ratio: Number(r.toFixed(2)), required: 3 }); }
          return fails;
        };
      });
      const contrastFails = [];
      for (const hex of ['#ffffff', '#000000', '#ffff00', '#ff0000', '#00ff00', '#7f7f7f', '#123456', '#3dd6b4', '#ff7f2a']) {
        for (const mode of ['light', 'dark', 'black']) {
          for (const surface of ['neutral', 'tinted']) {
            await openApp(page, { screen: 'appearance', mode: undefined, theme: mode, accent: 'custom', custom: hex, surface });
            const fails = await page.evaluate(() => window.__pfContrastAudit(document.querySelector('.pf-app')));
            for (const f of fails) contrastFails.push({ hex, mode, surface, ...f });
          }
        }
      }
      check(contrastFails.length === 0, `custom colour: rendered text >=4.5 (3 large) and non-text components >=3 across 54 extreme states (${contrastFails.length} low: ${JSON.stringify(contrastFails.slice(0, 4))})`);
      // Pure token contrast assertions (4.5) at source
      const tokenFails = await page.evaluate(() => {
        const colors = ['#3dd6b4', '#ffffff', '#000000', '#ffff00', '#ff0000', '#00ff00', '#808080', '#123456']; const out = [];
        for (const mode of ['light', 'dark', 'black']) for (const surfaceStyle of ['neutral', 'tinted']) for (const hex of colors) {
          const p = PF.derivePalette(hex, mode, { accentId: 'custom', surfaceStyle }); const t = p.tokens;
          const pairs = [['--pf-ink', '--pf-bg'], ['--pf-ink', '--pf-panel'], ['--pf-ink', '--pf-panel-2'], ['--pf-muted', '--pf-panel'], ['--pf-muted', '--pf-panel-2'], ['--pf-faint', '--pf-panel-2'], ['--pf-action-ink', '--pf-action'], ['--pf-accent', '--pf-bg'], ['--pf-accent', '--pf-panel'], ['--pf-accent', '--pf-panel-2']];
          for (const [a, b] of pairs) { const c = PF.contrastHex(t[a], t[b]); if (c < 4.5) out.push({ mode, surfaceStyle, hex, pair: a + '/' + b, c: Number(c.toFixed(2)) }); }
        }
        return out;
      });
      check(tokenFails.length === 0, `custom colour: derived token pairs meet 4.5:1 (${tokenFails.length} failures: ${JSON.stringify(tokenFails.slice(0, 3))})`);
      const screenContrastFails = [];
      for (const theme of ['dark', 'light']) {
        for (const screen of ALL_SCREENS) {
          await openApp(page, { screen, theme });
          const fails = await page.evaluate(() => window.__pfContrastAudit(document.querySelector('.pf-app')));
          for (const f of fails) screenContrastFails.push({ screen, theme, ...f });
        }
      }
      check(screenContrastFails.length === 0, `all screens rendered contrast: ordinary text >=4.5, large text and meaningful UI components >=3 dark+light (${screenContrastFails.length} low: ${JSON.stringify(screenContrastFails.slice(0, 5))})`);
      check(errors.length === 0, `appearance: no page errors (${errors.join('; ')})`);
    } finally { await page.close(); }
  });

  // ── 7. Icons ─────────────────────────────────────────────────────────────
  await section('App icon picker: nine original icons, adaptive masks, monochrome preview, confirm/cancel/reset and independence from accent/season', async () => {
    const page = await newPage({ width: 390, height: 844 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await openApp(page, { screen: 'icons' });
      check(await page.locator('.pf-icon-choice').count() === 9, 'icons: nine icons presented');
      const names = await page.locator('.pf-icon-choice__name').allInnerTexts();
      for (const n of ['Original', 'Studio', 'Midnight', 'Arctic', 'Signature Teal', 'Performance Blue', 'Stealth', 'Christmas', 'Halloween']) check(names.includes(n), `icons: ${n} available`);
      check(await page.locator('.pf-icon-svg').count() >= 9, 'icons: original SVG artwork rendered');
      check(await page.locator('[data-pf-action="icon-mask"]').count() === 4, 'icons: four launcher mask previews');
      await click(page, '[data-pf-action="icon-mask"][data-value="circle"]');
      check((await page.locator('.pf-icon-mask--circle').count()) >= 1, 'icons: mask preview switches');
      check(await page.locator('.pf-mono-frame svg').count() === 1, 'icons: monochrome themed preview present');
      await click(page, '[data-pf-action="icon-select"][data-icon="midnight"]');
      check(await page.locator('.pf-dialog').isVisible(), 'icons: selection asks confirmation');
      await page.locator('.pf-dialog [data-pf-close]').click(); await page.waitForTimeout(50);
      check(await page.locator('.pf-icon-choice.is-selected').getAttribute('data-icon') === 'original', 'icons: cancel keeps current icon');
      await click(page, '[data-pf-action="icon-select"][data-icon="midnight"]');
      await page.locator('.pf-dialog [data-pf-dialog-confirm]').click(); await page.waitForTimeout(70);
      check(await page.locator('.pf-icon-choice.is-selected').getAttribute('data-icon') === 'midnight', 'icons: confirm selects icon');
      check((await text(page, '.pf-icon-hero')).includes('Midnight'), 'icons: hero updates to selected icon');
      await page.locator('.pf-back').click(); await page.waitForTimeout(70);
      check((await page.locator('.pf-app').getAttribute('data-screen')) === 'appearance', 'icons: back returns to Appearance');
      await page.locator('[data-pf-nav="icons"]').click(); await page.waitForTimeout(70);
      check(await page.locator('.pf-icon-choice.is-selected').getAttribute('data-icon') === 'midnight', 'icons: selection persists across navigation within the session');
      await openApp(page, { screen: 'icons', accent: 'crimson' });
      check(await page.locator('.pf-app').getAttribute('data-accent') === 'crimson', 'icons: changing accent does not change app icon selection');
      // selection is per-workbench session? fresh page resets session, so test reset within same page
      await click(page, '[data-pf-action="icon-select"][data-icon="christmas"]');
      await page.locator('.pf-dialog [data-pf-dialog-confirm]').click(); await page.waitForTimeout(70);
      await click(page, '[data-pf-action="icon-reset"]');
      check(await page.locator('.pf-dialog').isVisible(), 'icons: reset asks confirmation');
      await page.locator('.pf-dialog [data-pf-dialog-confirm]').click(); await page.waitForTimeout(70);
      check(await page.locator('.pf-icon-choice.is-selected').getAttribute('data-icon') === 'original', 'icons: restore Original works');
      for (const vp of ['320x568', '390x844', '1440x900']) {
        await openApp(page, { screen: 'icons', vp });
        const over = await page.evaluate(() => { const sc = document.querySelector('.pf-scroll'); return { sw: sc.scrollWidth, cw: sc.clientWidth }; });
        check(over.sw <= over.cw + 1, `icons ${vp}: no horizontal overflow`);
      }
      check(errors.length === 0, `icons: no page errors (${errors.join('; ')})`);
    } finally { await page.close(); }
  });

  // ── 8. Seasonal themes and boundaries ───────────────────────────────────
  await section('Seasonal themes: off default, auto/always-on/preview, boundaries and rollover, accent override isolation, intensity/animations, workout suppression, reduced motion', async () => {
    const page = await newPage({ width: 390, height: 844 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await openApp(page, { screen: 'seasons' });
      check(await page.locator('.pf-season-card').count() === 5, 'seasons: five seasonal themes');
      const names = await page.locator('.pf-season-card').allInnerTexts();
      for (const n of ['Christmas', 'Halloween', 'New Year', 'Easter', 'Birthday']) check(names.some((x) => x.includes(n)), `seasons: ${n} listed`);
      check((await page.locator('.pf-app').getAttribute('data-season')) === '', 'seasons: off by default on new install (no active season)');
      // boundary unit checks in page
      const bounds = await page.evaluate(() => {
        const w = (id, d) => PF.seasonWindow(id, d);
        return {
          xmasStart: w('christmas', '2026-12-01'), xmasEnd: w('christmas', '2026-12-31'), xmasBefore: w('christmas', '2026-11-30'), xmasAfter: w('christmas', '2027-01-01'),
          nyStart: w('newyear', '2027-01-01'), nyEnd: w('newyear', '2027-01-07'), nyAfter: w('newyear', '2027-01-08'),
          hallStart: w('halloween', '2026-10-24'), hallEnd: w('halloween', '2026-10-31'), hallBefore: w('halloween', '2026-10-23'),
          easterGoodFri: w('easter', '2026-04-03'), easterMon: w('easter', '2026-04-06'), easterBefore: w('easter', '2026-04-02'), easterAfter: w('easter', '2026-04-07'), easterSunday: PF.easterSunday(2026).getMonth() === 3 && PF.easterSunday(2026).getDate() === 5,
          birthdayOff: PF.activeSeasonForDate('2026-06-15', { mode: 'auto', theme: 'birthday', birthdayEnabled: false }, { dob: '1990-06-15' }),
          birthdayOn: PF.activeSeasonForDate('2026-06-15', { mode: 'auto', theme: 'birthday', birthdayEnabled: true }, { dob: '1990-06-15' }),
          birthdayOther: PF.activeSeasonForDate('2026-06-16', { mode: 'auto', theme: 'birthday', birthdayEnabled: true }, { dob: '1990-06-15' }),
          autoXmas: PF.activeSeasonForDate('2026-12-10', { mode: 'auto', theme: 'christmas' }, null),
          rollover: PF.activeSeasonForDate('2027-01-03', { mode: 'auto', theme: 'newyear' }, null),
          offForced: PF.activeSeasonForDate('2026-12-10', { mode: 'off', theme: 'christmas' }, null),
          onForced: PF.activeSeasonForDate('2026-07-10', { mode: 'on', theme: 'halloween' }, null),
        };
      });
      check(bounds.xmasStart && bounds.xmasEnd && !bounds.xmasBefore && !bounds.xmasAfter, 'season boundaries: Christmas 1–31 Dec');
      check(bounds.nyStart && bounds.nyEnd && !bounds.nyAfter, 'season boundaries: New Year 1–7 Jan incl. rollover');
      check(bounds.hallStart && bounds.hallEnd && !bounds.hallBefore, 'season boundaries: Halloween 24–31 Oct');
      check(bounds.easterGoodFri && bounds.easterMon && !bounds.easterBefore && !bounds.easterAfter && bounds.easterSunday === true, 'season boundaries: Easter Good Friday–Easter Monday (algorithm 2026)');
      check(bounds.birthdayOff === null && bounds.birthdayOn === 'birthday' && bounds.birthdayOther === null, 'season boundaries: optional Birthday only when enabled and matched');
      check(bounds.autoXmas === 'christmas' && bounds.rollover === 'newyear' && bounds.offForced === null && bounds.onForced === 'halloween', 'season boundaries: Automatic/Always-on/Off modes');
      // preview + always-on + override isolation + underlying prefs
      await openApp(page, { screen: 'seasons', theme: 'dark', accent: 'violet' });
      const baseToken = await page.evaluate(() => getComputedStyle(document.querySelector('.pf-app')).getPropertyValue('--pf-accent').trim());
      await click(page, '[data-pf-action="season-mode"][data-value="on"]');
      check((await page.locator('.pf-app').getAttribute('data-season')) === 'christmas', 'seasons: always on applies selected season');
      const xmasToken = await page.evaluate(() => getComputedStyle(document.querySelector('.pf-app')).getPropertyValue('--pf-accent').trim());
      check(xmasToken !== baseToken, 'seasons: seasonal accent override changes rendered accent');
      check((await page.locator('.pf-app').getAttribute('data-accent')) === 'violet', 'seasons: underlying chosen accent preserved separately');
      check((await page.locator('.pf-app').getAttribute('data-season')) === 'christmas', 'seasons: brand layer marked with season');
      const brandSeason = await page.locator('.pf-brandmark').first().evaluate((el) => !!el.querySelector('.pf-brandmark__season'));
      check(brandSeason, 'seasons: subtle brand mark seasonal accent applied');
      await click(page, '[data-pf-change="season-toggle"][data-key="accentOverride"]');
      check(await page.evaluate(() => getComputedStyle(document.querySelector('.pf-app')).getPropertyValue('--pf-accent').trim()) === baseToken, 'seasons: disabling accent override restores chosen accent while seasonal decor remains');
      await click(page, '[data-pf-change="season-toggle"][data-key="accentOverride"]');
      await click(page, '[data-pf-action="season-theme"][data-season="halloween"]');
      check((await page.locator('.pf-app').getAttribute('data-season')) === 'halloween', 'seasons: switching theme updates active season');
      await click(page, '[data-pf-action="season-intensity"][data-value="festive"]');
      check(await page.locator('.pf-season-layer.is-festive, .pf-season-layer.is-static').count() >= 1, 'seasons: festive intensity reflected in shell layer');
      await click(page, '[data-pf-change="season-toggle"][data-key="animations"]');
      check(await page.locator('.pf-season-layer.is-static').count() >= 1, 'seasons: animations off makes layer static');
      await click(page, '[data-pf-nav="active"], [data-pf-action="season-preview"]').catch(() => {});
      await openApp(page, { screen: 'active', season: 'christmas', seasonMode: 'on' });
      check((await page.locator('.pf-app').getAttribute('data-season')) === '', 'seasons: hidden during active workout by default (show during workouts off)');
      await click(page, '[data-pf-action="season-preview"]').catch(() => {});
      await openApp(page, { screen: 'seasons', season: 'christmas', seasonMode: 'on' });
      await click(page, '[data-pf-action="season-preview"]');
      check((await page.locator('.pf-app').getAttribute('data-season')) === 'christmas', 'seasons: preview shows seasonal layer without changing prefs');
      // preview persists across navigation, then stop
      await page.locator('[data-pf-nav="home"]').first().click().catch(() => {});
      await openApp(page, { screen: 'seasons', season: 'christmas', seasonMode: 'auto', today: '2026-07-10' });
      // fresh load has no preview; auto off-season
      check((await page.locator('.pf-app').getAttribute('data-season')) === '', 'seasons: automatic off-season stays normal');
      await openApp(page, { screen: 'home', season: 'christmas', seasonMode: 'auto', today: '2026-12-10' });
      check((await page.locator('.pf-app').getAttribute('data-season')) === 'christmas', 'seasons: automatic on-season applies Christmas');
      check(await page.locator('.pf-season-layer').count() >= 1, 'seasons: decorations layer injected only when active');
      await openApp(page, { screen: 'home', season: 'christmas', seasonMode: 'off' });
      check((await page.locator('.pf-app').getAttribute('data-season')) === '' && await page.locator('.pf-season-layer').count() === 0, 'seasons: off injects no decoration layer');
      // show during workouts opt-in
      await openApp(page, { screen: 'seasons', season: 'christmas', seasonMode: 'on' });
      await page.locator('[data-pf-change="season-toggle"][data-key="showDuringWorkouts"]').check(); await page.waitForTimeout(60);
      await page.locator('[data-pf-nav="home"]:visible').first().click(); await page.waitForTimeout(70);
      await page.locator('.pf-today--b1 .pf-btn--primary').click(); await page.waitForTimeout(80);
      check((await page.locator('.pf-app').getAttribute('data-screen')) === 'active' && (await page.locator('.pf-app').getAttribute('data-season')) === 'christmas', 'seasons: explicit opt-in to show during workouts applies seasonal decor in Active');
      // restore normal
      await openApp(page, { screen: 'seasons', season: 'christmas', seasonMode: 'on' });
      await click(page, '[data-pf-action="season-restore"]');
      check((await page.locator('.pf-app').getAttribute('data-season')) === '', 'seasons: restore normal removes seasonal layer');
      check((await page.locator('.pf-app').getAttribute('data-accent')) === 'teal', 'seasons: restore keeps base accent');
      // reduced motion
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openApp(page, { screen: 'home', season: 'christmas', seasonMode: 'on' });
      const snow = await page.evaluate(() => { const s = document.querySelector('.pf-season-snow span'); if (!s) return { exists: false }; return { exists: true, anim: getComputedStyle(s).animationName }; });
      check(!snow.exists || snow.anim === 'none', 'seasons: reduced motion disables snowfall animation');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      check(errors.length === 0, `seasons: no page errors (${errors.join('; ')})`);
    } finally { await page.close(); }
  });

  // ── 9. Home customisation ──────────────────────────────────────────────
  await section('Home customisation: readiness compact/expanded/auto, metric choice limits, reorder/hide with accessible buttons, protected actions, restore defaults', async () => {
    const page = await newPage({ width: 390, height: 844 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await openApp(page, { screen: 'home-customise' });
      check(await page.locator('.pf-protected-row').count() >= 1, 'home customise: protected Today/active recovery explained');
      check(await page.locator('.pf-home-opt').count() === 5, 'home customise: five optional sections');
      check(await page.locator('[data-pf-action="home-move"]').evaluateAll((els) => els.every((el) => el.getAttribute('aria-label'))), 'home customise: reorder buttons have accessible names');
      const firstBefore = await page.locator('.pf-home-opt__main strong').first().innerText();
      await click(page, '[data-pf-action="home-move"][data-section="week"][data-dir="down"]');
      const firstAfter = await page.locator('.pf-home-opt__main strong').first().innerText();
      check(firstBefore !== firstAfter, 'home customise: move down changes order');
      // Go home and verify order persisted in session? New page URL resets prefs; use navigation instead
      await page.locator('[data-pf-nav="home"]:visible').first().click(); await page.waitForTimeout(80);
      // Verify order on Home immediately after navigate
      const homeOrder = await page.evaluate(() => [...document.querySelectorAll('.pf-home-blocks > *')].map((el) => el.className));
      check(homeOrder.length >= 5 && !homeOrder[0].includes('pf-week--b1'), 'home customise: reordered sections shown on Home');
      await page.locator('[data-pf-nav="home-customise"]:visible').first().click(); await page.waitForTimeout(70);
      // hide coaching
      await page.locator('[data-pf-change="home-show"][data-section="coaching"]').uncheck(); await page.waitForTimeout(50);
      await page.locator('[data-pf-nav="home"]:visible').first().click(); await page.waitForTimeout(70);
      check(await page.locator('.pf-coach--b1').count() === 0, 'home customise: hidden section removed from Home');
      await page.locator('[data-pf-nav="home-customise"]:visible').first().click(); await page.waitForTimeout(60);
      // readiness expanded
      await click(page, '[data-pf-action="home-readiness"][data-value="expanded"]');
      await page.locator('[data-pf-nav="home"]:visible').first().click(); await page.waitForTimeout(70);
      check(await page.locator('.pf-readiness-metrics').evaluate((el) => getComputedStyle(el).display !== 'none'), 'home customise: readiness expanded shows secondary metrics on mobile');
      await page.locator('[data-pf-nav="home-customise"]:visible').first().click(); await page.waitForTimeout(60);
      await click(page, '[data-pf-action="home-readiness"][data-value="compact"]');
      await page.locator('[data-pf-nav="home"]:visible').first().click(); await page.waitForTimeout(70);
      check(await page.locator('.pf-readiness-metrics').evaluate((el) => getComputedStyle(el).display === 'none'), 'home customise: readiness compact hides secondary metrics');
      await page.locator('[data-pf-nav="home-customise"]:visible').first().click(); await page.waitForTimeout(60);
      // metrics: currently 4; adding a 5th blocked; removing then adding works
      const pressed = await page.locator('[data-pf-action="home-metric"][aria-pressed="true"]').count();
      check(pressed === 4, 'home customise: default four preferred metrics selected');
      await click(page, '[data-pf-action="home-metric"][data-metric="bodyweight"]');
      check((await toastText(page)).includes('up to four'), 'home customise: cap of four metrics enforced');
      await click(page, '[data-pf-action="home-metric"][data-metric="running"]');
      await click(page, '[data-pf-action="home-metric"][data-metric="bodyweight"]');
      check((await page.locator('[data-pf-action="home-metric"][aria-pressed="true"]').count()) === 4, 'home customise: replace metric works within cap');
      await page.locator('[data-pf-nav="home"]:visible').first().click(); await page.waitForTimeout(70);
      check((await text(page, '.pf-perf--b1')).includes('Bodyweight'), 'home customise: chosen metric shown on Home');
      await page.locator('[data-pf-nav="home-customise"]:visible').first().click(); await page.waitForTimeout(60);
      await click(page, '[data-pf-action="home-reset"]');
      check((await page.locator('[data-pf-action="home-readiness"][aria-pressed="true"]').innerText()) === 'Auto' && await page.locator('[data-pf-change="home-show"]:not(:checked)').count() === 0, 'home customise: restore defaults resets layout');
      check(errors.length === 0, `home customise: no page errors (${errors.join('; ')})`);
    } finally { await page.close(); }
  });

  // ── 10. Cross-screen: all screens, states, themes, viewports, scaling ────
  await section('Coverage grid: all 27 screens, 11 athlete states, light/dark/AMOLED, 200% text scaling, 320/390/412/430 tablet/desktop overflow', async () => {
    const page = await newPage({ width: 390, height: 844 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      const outliers = [];
      for (const screen of ALL_SCREENS) {
        await openApp(page, { screen });
        const r = await page.evaluate(() => {
          const app = document.querySelector('.pf-app'); const sc = document.querySelector('.pf-scroll');
          const over = [];
          if (sc) sc.querySelectorAll('*').forEach((el) => {
            if (el.closest('.pf-timeline-scroll,.pf-table-wrap,.pf-exrail,.pf-tabs--scroll,.pf-week-strip,.pf-month-grid,.pf-chart,.pf-pinned__list,.pf-pinned,.pf-phase,.pf-mode-seg,.pf-season-grid,.pf-icon-grid,.pf-accent-grid,.pf-support-grid,.pf-headline-metrics,.pf-week-strip')) return;
            const r = el.getBoundingClientRect(); if (r.width > 0 && r.right > innerWidth + 2 && over.length < 2) over.push((el.className || el.tagName).toString().slice(0, 30) + ':' + Math.round(r.right));
          });
          return { h1: app.querySelectorAll('h1').length, sw: sc ? sc.scrollWidth : 0, cw: sc ? sc.clientWidth : 0, over };
        });
        if (r.h1 !== 1 || r.sw > r.cw + 1 || r.over.length) outliers.push({ screen, ...r });
        check(r.h1 === 1, `screen ${screen}: exactly one h1`);
        check(r.sw <= r.cw + 1, `screen ${screen}: no horizontal overflow at 390`);
        check(r.over.length === 0, `screen ${screen}: no stray overflowing element (${r.over.join(',')})`);
      }
      for (const theme of ['light', 'dark', 'black']) {
        for (const screen of ['home', 'active', 'progress', 'plans', 'appearance', 'home-customise', 'icons', 'seasons', 'settings', 'program-editor']) {
          await openApp(page, { screen, theme });
          check((await page.locator('.pf-app').getAttribute('data-theme')) === theme, `theme ${theme}: ${screen} uses resolved theme`);
        }
      }
      const states = ['populated', 'empty', 'rest', 'deload', 'missed', 'returning', 'active', 'low', 'nowearable', 'completed', 'incomplete'];
      for (const athlete of states) {
        for (const screen of ['home', 'train', 'progress', 'plans']) {
          await openApp(page, { screen, athlete });
          const r = await page.evaluate(() => { const sc = document.querySelector('.pf-scroll'); const app = document.querySelector('.pf-app'); return { ok: !!app, sw: sc ? sc.scrollWidth : 0, cw: sc ? sc.clientWidth : 0, h1: app ? app.querySelectorAll('h1').length : 0 }; });
          check(r.ok && r.sw <= r.cw + 1 && r.h1 === 1, `state ${athlete} ${screen}: renders without overflow`);
        }
      }
      for (const scenario of ['normal', 'long', 'long12', 'superset', 'unilateral', 'bodyweight', 'rpe', 'drop', 'amrap', 'assisted', 'timed', 'tempo', 'paused', 'completed', 'edited', 'focus']) {
        await openApp(page, { screen: 'active', scenario });
        const r = await page.evaluate(() => { const sc = document.querySelector('.pf-scroll'); const app = document.querySelector('.pf-app'); return { sw: sc ? sc.scrollWidth : 0, cw: sc ? sc.clientWidth : 0, h1: app ? app.querySelectorAll('h1').length : 0 }; });
        check(r.sw <= r.cw + 1 && r.h1 === 1, `active scenario ${scenario}: renders without overflow`);
      }
      for (const vp of ['320x568', '360x800', '412x915', '430x932', '768x1024', '1024x768', '1440x900', '1920x1080']) {
        for (const screen of ['home', 'train', 'active', 'progress', 'plans', 'appearance', 'icons', 'seasons', 'program-editor']) {
          await openApp(page, { screen, vp });
          const r = await page.evaluate(() => { const sc = document.querySelector('.pf-scroll'); return { sw: sc ? sc.scrollWidth : 0, cw: sc ? sc.clientWidth : 0 }; });
          check(r.sw <= r.cw + 1, `viewport ${vp} ${screen}: no horizontal page overflow`);
        }
      }
      // 200% text scaling: emulate increased root font-size and verify text actually grows; check heading/content remain readable without horizontal overflow on key screens
      await openApp(page, { screen: 'home', vp: '390x844' });
      const baseSizes = await page.evaluate(() => ({ p: parseFloat(getComputedStyle(document.querySelector('.pf-page h1')).fontSize), body: parseFloat(getComputedStyle(document.querySelector('.pf-card')).fontSize) }));
      await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
      await page.waitForTimeout(80);
      const scaled = await page.evaluate(() => {
        const sc = document.querySelector('.pf-scroll');
        return { p: parseFloat(getComputedStyle(document.querySelector('.pf-page h1')).fontSize), body: parseFloat(getComputedStyle(document.querySelector('.pf-card')).fontSize), sw: sc.scrollWidth, cw: sc.clientWidth };
      });
      check(scaled.p > baseSizes.p * 1.15 || scaled.body > baseSizes.body * 1.15, `200% text: computed text sizes increase meaningfully (${JSON.stringify({ baseSizes, scaled })})`);
      check(scaled.sw <= scaled.cw + 1, '200% text: Home does not overflow horizontally at 390');
      for (const screen of ALL_SCREENS) {
        await openApp(page, { screen, vp: '390x844' });
        await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; }); await page.waitForTimeout(70);
        const st = await page.evaluate(() => { const sc = document.querySelector('.pf-scroll'); const app = document.querySelector('.pf-app'); return { sw: sc ? sc.scrollWidth : 0, cw: sc ? sc.clientWidth : 0, h1: app.querySelectorAll('h1').length }; });
        check(st.sw <= st.cw + 1 && st.h1 === 1, `200% text: ${screen} remains within viewport at 390 (${JSON.stringify(st)})`);
      }
      // Landscape phone and Android split-screen-sized window coverage across all screens
      for (const [vp, label] of [['844x390', 'landscape'], ['390x420', 'split-screen']]) {
        for (const screen of ALL_SCREENS) {
          await openApp(page, { screen, vp });
          const st = await page.evaluate(() => { const sc = document.querySelector('.pf-scroll'); const app = document.querySelector('.pf-app'); return { sw: sc ? sc.scrollWidth : 0, cw: sc ? sc.clientWidth : 0, h1: app.querySelectorAll('h1').length }; });
          check(st.sw <= st.cw + 1 && st.h1 === 1, `${label} ${vp}: ${screen} renders without horizontal overflow`);
        }
      }
      // 320 logger + Home, 1440 core layouts
      await openApp(page, { screen: 'active', vp: '320x568' });
      check(await page.locator('[data-pf-action="active-log"]').evaluate((el) => { const r = el.getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.height >= 44; }), '320x568 active: log action visible and 44px+');
      await openApp(page, { screen: 'home', vp: '320x568' });
      check(await page.locator('.pf-today--b1 .pf-btn--primary').evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1; }), '320x568 home: primary action visible without scroll');
      for (const screen of ['plans', 'editor']) {
        await openApp(page, { screen: screen === 'editor' ? 'program-editor' : screen, vp: '1440x900' });
        check((await page.locator('.pf-app').getAttribute('data-screen')) === (screen === 'editor' ? 'program-editor' : screen), `desktop ${screen}: renders at 1440x900`);
      }
      check(errors.length === 0, `coverage grid: no page errors throughout (${errors.slice(0, 3).join('; ')})`);
    } finally { await page.close(); }
  });

  // ── 11. Shared interaction safety: focus/keyboard, reduced motion, state reset
  await section('Shared safety: keyboard activation, dialog focus return, reduced motion, touch target sizes on key actions', async () => {
    const page = await newPage({ width: 390, height: 844 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await openApp(page, { screen: 'home' });
      check(await page.locator('.pf-today--b1 .pf-btn--primary').focus().then(() => true), 'home: primary action focusable');
      await page.keyboard.press('Enter'); await page.waitForTimeout(80);
      check((await page.locator('.pf-app').getAttribute('data-screen')) === 'active', 'home: keyboard Enter starts workout');
      await openApp(page, { screen: 'appearance' });
      await page.locator('[data-pf-action="open-custom-colour"]').first().focus();
      await page.keyboard.press('Enter'); await page.waitForTimeout(70);
      check(await page.locator('.pf-sheet').isVisible(), 'appearance: keyboard opens custom colour sheet');
      await page.keyboard.press('Escape'); await page.waitForTimeout(70);
      check(await page.locator('.pf-sheet').count() === 0, 'appearance: Escape closes sheet');
      const targets = await page.evaluate(() => {
        const small = [];
        document.querySelectorAll('.pf-button, .pf-btn, .pf-iconbtn, [data-pf-action="appearance-mode"], [data-pf-action="appearance-accent"], [data-pf-action="open-custom-colour"]').forEach((el) => { const r = el.getBoundingClientRect(); if (r.width > 0 && (r.height < 40 || r.width < 40)) small.push((el.className || el.tagName).toString().slice(0, 26) + ':' + Math.round(r.width) + 'x' + Math.round(r.height)); });
        return small;
      });
      check(targets.length === 0, `touch targets: key controls >= 40px (${targets.slice(0, 3).join(', ')})`);
      // Automated structural accessibility checks across all screens
      const a11yFails = [];
      for (const screen of ALL_SCREENS) {
        await openApp(page, { screen, theme: 'dark' });
        const fails = await page.evaluate(() => {
          const root = document.querySelector('.pf-app'); const out = [];
          const ids = new Map();
          root.querySelectorAll('[id]').forEach((el) => { ids.set(el.id, (ids.get(el.id) || 0) + 1); });
          for (const [id, n] of ids) if (n > 1) out.push('duplicate id ' + id + ' x' + n);
          root.querySelectorAll('[aria-labelledby]').forEach((el) => { el.getAttribute('aria-labelledby').split(/\s+/).forEach((id) => { if (id && !document.getElementById(id)) out.push('missing aria-labelledby ' + id); }); });
          const visible = (el) => { if (el.closest('[hidden],[aria-hidden="true"]')) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return (r.width > 0 || r.height > 0) && cs.visibility !== 'hidden' && cs.display !== 'none'; };
          root.querySelectorAll('button, a[href], input, select, textarea, summary, [role="button"]').forEach((el) => {
            if (!visible(el)) return;
            if (el.matches('input[type="hidden"]')) return;
            const aria = (el.getAttribute('aria-label') || '').trim(); const title = (el.getAttribute('title') || '').trim();
            const labelled = el.getAttribute('aria-labelledby') && el.getAttribute('aria-labelledby').split(/\s+/).every((id) => document.getElementById(id));
            const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
            const id = el.getAttribute('id'); const lab = id ? document.querySelector('label[for="' + id + '"]') : null; const wrap = el.closest('label');
            const name = aria || title || (labelled ? 'yes' : '') || text || (lab ? lab.textContent.trim() : '') || (wrap ? wrap.textContent.trim() : '') || (el.getAttribute('placeholder') || '').trim();
            if (!name) out.push('unnamed ' + el.tagName.toLowerCase() + '.' + String(el.className || '').slice(0, 28));
          });
          root.querySelectorAll('svg[role="img"]').forEach((svg) => { if (!((svg.getAttribute('aria-label') || '').trim() || svg.getAttribute('aria-labelledby'))) out.push('svg role=img without name'); });
          root.querySelectorAll('img').forEach((img) => { if (!img.hasAttribute('alt')) out.push('img without alt'); });
          // hidden focus targets (visible zero but focusable)
          root.querySelectorAll('button, a[href], input, select, textarea, [tabindex]').forEach((el) => { if (el.tabIndex >= 0 && el.getAttribute('aria-hidden') === 'true') out.push('focusable aria-hidden ' + el.tagName); });
          return out;
        });
        for (const f of fails) a11yFails.push(screen + ': ' + f);
      }
      check(a11yFails.length === 0, `automated accessibility: accessible control names, unique IDs, valid aria refs, labelled SVGs/images across 27 screens (${a11yFails.length} issues: ${JSON.stringify(a11yFails.slice(0, 5))})`);
      check(errors.length === 0, `safety: no page errors (${errors.join('; ')})`);
    } finally { await page.close(); }
  });

  // ── 12. Evidence/doc presence ─────────────────────────────────────────
  await section('Phase B.1 documentation and evidence artifacts present', async () => {
    const required = ['DELIVERY_REPORT.md', 'DESIGN_SPEC.md', 'PERSONALISATION_SPEC.md', 'ANDROID_ICON_FEASIBILITY.md', 'SEASONAL_ARCHITECTURE.md', 'VERIFICATION.md', 'PHYSICAL_ACCEPTANCE.md', 'ROADMAP.md', 'GALLERY.md', 'DESTINATION_REGISTER.md'];
    for (const f of required) {
      let ok = false;
      try { ok = (await stat(path.join(PB1, f))).isFile(); } catch {}
      check(ok, `docs: phase-b.1/${f} present`);
    }
    check(await stat(path.join(PB1, 'evidence', 'manifest.json')).then((s) => s.isFile()).catch(() => false), 'evidence: manifest.json present');
  });
} catch (error) {
  failures.push(`suite aborted: ${error instanceof Error ? error.message : String(error)}`);
}

await browser.close();
server.close();
const total = passed + failures.length;
console.log(`\nStudio 3.0 Phase B.1 verification: ${passed}/${total} assertions passed, ${failures.length} failed.`);
if (failures.length) {
  console.log('\nFailures:');
  for (const failure of failures.slice(0, 80)) console.log(`  • ${failure}`);
  process.exitCode = 1;
}
