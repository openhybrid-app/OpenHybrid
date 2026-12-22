// ============================================================================
// openHybrid — Program-detail viewport check (week-at-a-glance + progression + CTA)
// ----------------------------------------------------------------------------
// jsdom can't verify pixel geometry, so this drives the REAL detail page in a
// headless Chromium and asserts the mobile layout contract for the progression
// work:
//   • no document-level horizontal scroll at 320/360/390/412 (normal font);
//   • the week-at-a-glance rows, week bar, progression phases and CTA actions
//     stay within the viewport at every width AND at 1.5× system font;
//   • CTA action buttons are >= ~44px tall and never clipped (the old
//     Customize/Compare clip);
//   • stepping the schedule week updates the view and shows a "Changes from
//     Week 1" summary WITHOUT mutating the active program's week.
//   • Shed PPLUL exposes its performance-based guidance and exact paused-lift
//     variations rather than retaining the retired fixed-wave copy.
//
// Standalone and optional locally. `--required` makes missing browser tooling a
// hard failure, and is always used by the publication verification workflow.
//
//   node scripts/program-detail-viewport-check.mjs
// ============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIDTHS = [320, 360, 390, 412];

const browserRuntime = await resolveChromium();
if (!browserRuntime) process.exit(0);
const { chromium, executablePath: exe } = browserRuntime;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\//, '') || 'index.html';
    const buf = await readFile(path.join(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(buf);
  } catch { res.writeHead(404); res.end('nope'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;

const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); };
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });

async function openDetail(width, fontPx) {
  const ctx = await createBrowserContext(browser, { viewport: { width, height: 800 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('hybrid_engine_v2_state', JSON.stringify({ schemaVersion: 2, settings: { sex: 'male', name: 'A', onboardingComplete: true }, currentWeek: '5', activeProgramId: 'hybrid_engine' }));
  });
  await page.goto(BASE, { waitUntil: 'load' });
  await page.addStyleTag({ content: `*{transition:none!important;animation:none!important;}${fontPx ? `html{font-size:${fontPx}px!important;}` : ''}` });
  await page.waitForTimeout(500);
  await page.click('.nav-item[data-target="program"]');
  await page.waitForTimeout(300);
  // Open the active programme from its visible banner (the first matching
  // control in the document can be a hidden Home preview for a later week).
  await page.click('#activeProgBanner [data-action="open-program-detail"]');
  await page.waitForTimeout(300);
  return { ctx, page };
}

// Geometry of the progression additions + CTA. `scope` restricts the overflow
// check to our own components (the shared similar-programs card has a separate,
// pre-existing large-font issue outside this work).
async function measure(page, checkDocOverflow) {
  return page.evaluate((checkDocOverflow) => {
    const vw = document.documentElement.clientWidth;
    const sel = '#programDetailContent .wag-row, #programDetailContent .wag-weekbar, #programDetailContent .wag-change, #programDetailContent .prog-phase, #programDetailContent .detail-cta-wrap, #programDetailContent .detail-cta-wrap *';
    const mine = [...document.querySelectorAll(sel)];
    let mineOverflow = 0;
    for (const e of mine) { const b = e.getBoundingClientRect(); if (b.width > 0 && b.right > vw + 0.5) mineOverflow++; }
    const cta = [...document.querySelectorAll('#programDetailContent .detail-cta-wrap button')].map(b => ({ h: b.getBoundingClientRect().height, r: b.getBoundingClientRect().right }));
    return {
      vw,
      docOverflow: checkDocOverflow ? (document.documentElement.scrollWidth > vw) : false,
      mineOverflow,
      wagRows: document.querySelectorAll('#programDetailContent .wag-row').length,
      phases: document.querySelectorAll('#programDetailContent .prog-phase').length,
      ctaMinH: cta.length ? Math.min(...cta.map(c => Math.round(c.h))) : 0,
      ctaClipped: cta.some(c => c.r > vw + 0.5),
    };
  }, checkDocOverflow);
}

for (const w of WIDTHS) {
  const { ctx, page } = await openDetail(w);
  const r = await measure(page, true);
  check(!r.docOverflow, `${w}px: document horizontal overflow`);
  check(r.mineOverflow === 0, `${w}px: ${r.mineOverflow} progression/CTA element(s) overflow the viewport`);
  check(r.wagRows > 0, `${w}px: week-at-a-glance rows missing`);
  check(r.phases > 0, `${w}px: progression phases missing`);
  check(r.ctaMinH >= 43, `${w}px: a CTA button is under ~44px tall (${r.ctaMinH})`);
  check(!r.ctaClipped, `${w}px: a CTA button is clipped past the right edge`);

  // PL4 replaced the day-preview sheet with an inline disclosure; the targets
  // must still fit every phone width (this used to be preview-viewport-check).
  const toggle = await page.$('#programDetailContent [data-action="toggle-plan-day"]');
  let panelOverflow = 0;
  if (toggle) {
    await toggle.click();
    await page.waitForTimeout(150);
    panelOverflow = await page.evaluate(() => {
      const vw = window.innerWidth;
      const panels = [...document.querySelectorAll('#programDetailContent .plan-day__panel:not([hidden])')];
      return panels.reduce((n, panel) => n + [...panel.querySelectorAll('*')].filter((el) => {
        const b = el.getBoundingClientRect();
        return b.width > 0 && (b.left < -0.5 || b.right > vw + 0.5);
      }).length, 0);
    });
  }
  check(!!toggle, `${w}px: no expandable plan day`);
  check(panelOverflow === 0, `${w}px: ${panelOverflow} element(s) in the expanded day overflow`);
  console.log(`  ${w}px  docOverflow=${r.docOverflow} mineOverflow=${r.mineOverflow} rows=${r.wagRows} phases=${r.phases} ctaMinH=${r.ctaMinH} ctaClipped=${r.ctaClipped} panelOverflow=${panelOverflow}`);
  await ctx.close();
}

// 1.5× font: our own components must still not overflow (doc-level card issue is
// pre-existing and out of scope, so we don't assert doc overflow here).
{
  const { ctx, page } = await openDetail(360, 24);
  const r = await measure(page, false);
  check(r.mineOverflow === 0, `360px @1.5x font: ${r.mineOverflow} progression/CTA element(s) overflow`);
  check(!r.ctaClipped, '360px @1.5x font: a CTA button is clipped');
  console.log(`  360px@1.5x  mineOverflow=${r.mineOverflow} ctaClipped=${r.ctaClipped}`);
  await ctx.close();
}

// Shed PPLUL's authored guidance must reach the real detail page. The catalogue
// tests pin its data; this pins the user-visible rendering path.
{
  const ctx = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('hybrid_engine_v2_state', JSON.stringify({
      schemaVersion: 5,
      settings: { sex: 'male', name: 'A', onboardingComplete: true, fitnessGoal: 'strength', fitnessLevel: 'intermediate' },
      weeks: {},
    }));
  });
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  await page.click('.nav-item[data-target="program"]');
  await page.waitForTimeout(350);
  await page.evaluate(() => {
    const button = document.createElement('button');
    button.setAttribute('data-action', 'open-program-detail');
    button.setAttribute('data-program-id', 'shed_pplul');
    button.hidden = true;
    document.body.appendChild(button);
    button.click();
    button.remove();
  });
  await page.waitForSelector('#programDetailScreen .detail-cta-secondary [data-program-id="shed_pplul"]', { timeout: 8000 });
  await page.waitForTimeout(400);

  const r = await page.evaluate(() => {
    const content = document.getElementById('programDetailContent');
    const text = (content?.textContent || '').replace(/\s+/g, ' ');
    return {
      weekBrief: document.querySelector('#programDetailScreen .jt-week-brief')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      programNotes: text.includes('Do not deload automatically'),
      pausedBench: text.includes('Paused Barbell Bench Press'),
      pausedDeadlift: text.includes('Paused Conventional Deadlift'),
      activeRecovery: text.includes('Active Recovery'),
      oldWave: /4×8 in weeks 1–3|Deloads in weeks 4 and 8|rep-PR assessment in week 12/i.test(text),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
  console.log(`  Shed PPLUL ${JSON.stringify(r)}`);
  check(/Performance-based/.test(r.weekBrief), 'Shed PPLUL week brief omits performance-based progression');
  check(r.programNotes, 'Shed PPLUL evidence-triggered deload guidance is not visible');
  check(r.pausedBench, 'Shed PPLUL paused bench is not visible');
  check(r.pausedDeadlift, 'Shed PPLUL paused deadlift is not visible');
  check(r.activeRecovery, 'Shed PPLUL active-recovery day is not visible');
  check(!r.oldWave, 'retired fixed-wave Shed PPLUL copy is still visible');
  check(!r.overflow, 'Shed PPLUL detail page overflows horizontally');
  check(errors.length === 0, `Shed PPLUL browser errors: ${errors.join(' | ')}`);
  await ctx.close();
}

// Week stepping updates the view and never mutates the active week.
{
  const { ctx, page } = await openDetail(390);
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).currentWeek);
  await page.evaluate(() => document.querySelector('.wag-week-btn[data-delta="-1"]:not([disabled]), [data-action="detail-week-step"][data-delta="-1"]:not([disabled])')?.click());
  await page.waitForTimeout(120);
  const r = await page.evaluate(() => ({
    week: (document.querySelector('.wag-week-num')?.textContent || '').replace(/\s+/g, ' ').trim(),
    hasChanges: !!document.querySelector('.wag-change'),
    current: JSON.parse(localStorage.getItem('hybrid_engine_v2_state')).currentWeek,
  }));
  check(r.current === before, `week preview mutated currentWeek (${before} → ${r.current})`);
  check(/Week 4 of/.test(r.week), `week step did not update the label (${r.week})`);
  console.log(`  week-step  label="${r.week}" changesShown=${r.hasChanges} currentWeekUnchanged=${r.current === before}`);
  await ctx.close();
}

// ── Phase 4B: the decision order, and no repeated labels ────────────────────
// The page has to answer "who is this for" before anything else, then the
// commitment, then whether the athlete owns the kit — and it must not restate
// level and equipment tier in a decorative tag row directly under the stats row
// that already carries them.
{
  const ctx = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // A strength athlete with a full-ish gym: the fixture must carry real answers,
  // otherwise "Who it's for" correctly declines to claim a match and there is
  // nothing to assert.
  await page.addInitScript(() => {
    localStorage.setItem('hybrid_engine_v2_state', JSON.stringify({
      schemaVersion: 5, currentWeek: '1', activeActivationId: 'a1',
      settings: { sex: 'male',
        name: 'A', onboardingComplete: true, weightUnit: 'kg', distanceUnit: 'km',
        fitnessGoal: 'strength', fitnessLevel: 'intermediate', equipmentTier: 'gym',
        equipment: {
          barbell: true, rack: true, dumbbells: true, pullupBar: true,
          cables: false, bands: false, kettlebells: false, ezBar: false, treadmill: false,
        },
      },
      weeks: {},
    }));
  });
  await page.goto(BASE, { waitUntil: 'load' });
  await page.addStyleTag({ content: '*{transition:none!important;animation:none!important;}' });
  await page.waitForTimeout(500);
  await page.click('.nav-item[data-target="program"]');
  await page.waitForTimeout(400);
  // PL1: there is no catalogue grid on the Plans home any more. Browse is the
  // one place the whole library is reachable, so open the programme there.
  await page.click('[data-action="open-browse"]');
  await page.waitForSelector('#plansBrowseSearch', { timeout: 8000 });
  await page.fill('#plansBrowseSearch', 'StrongLifts');
  await page.waitForSelector('#browseResults .browse-row[data-program-id="stronglifts_5x5"]', { timeout: 8000 });
  await page.click('#browseResults .browse-row[data-program-id="stronglifts_5x5"]');
  await page.waitForTimeout(500);

  const r = await page.evaluate(() => {
    const c = document.getElementById('programDetailContent');
    const top = (sel) => {
      const el = c.querySelector(sel);
      return el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null;
    };
    return {
      week: top('.plan-week'),
      progression: top('.plan-progression'),
      whoItsFor: top('.detail-fit'),
      equipment: top('.detail-equipment-block'),
      tabbar: top('.detail-tabbar'),
      verdict: c.querySelector('.detail-fit-verdict')?.textContent?.trim() || '',
      audience: c.querySelector('.detail-fit-audience')?.textContent?.trim() || '',
      reasons: c.querySelectorAll('.detail-fit-item--reason').length,
      cautions: c.querySelectorAll('.detail-fit-item--caution').length,
      difficultyTags: c.querySelectorAll('.detail-tag--difficulty').length,
      equipTierTags: c.querySelectorAll('.detail-tag--equipment').length,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
  console.log(`  plan order ${JSON.stringify(r)}`);

  // PL4 order: the training comes first, then how it progresses, then whether
  // the athlete can run it. There is no tab bar to hide the plan behind.
  check(r.week != null, 'the plan\'s week is missing from the plan page');
  check(r.progression != null, 'the progression section is missing');
  check(r.whoItsFor != null, 'the fit section is missing');
  check(r.audience.length > 0, 'the audience line is empty');
  check(r.verdict.length > 0, 'no fit verdict for an athlete who answered goal/level/equipment');
  check(r.reasons > 0, 'a matching programme states no reasons');
  check(r.equipment != null, 'equipment fit is missing from the plan page');
  if (r.week != null && r.progression != null) check(r.week < r.progression, 'the week must come before progression');
  if (r.progression != null && r.whoItsFor != null) check(r.progression < r.whoItsFor, 'fit must come after the training content');
  if (r.whoItsFor != null && r.equipment != null) check(r.whoItsFor < r.equipment, 'equipment fit belongs with the fit section');
  check(r.tabbar == null, 'the Overview | Structure | Plan tab bar must be gone');
  check(r.difficultyTags === 0, 'the difficulty tag repeats the facts row and the fit verdict');
  check(r.equipTierTags === 0, 'the equipment-tier tag repeats the equipment section below it');
  check(!r.overflow, 'horizontal overflow on the plan page');
  check(errors.length === 0, `browser errors: ${errors.join(' | ')}`);
  await ctx.close();
}

await browser.close();
server.close();

if (failures.length) {
  console.error('\nFAIL — program-detail layout regressions:\n  - ' + failures.join('\n  - '));
  process.exit(1);
}
console.log('\nPASS — 4B decision order with no repeated labels; week-at-a-glance, progression and CTA fit the phone viewport; week preview is non-mutating; Shed PPLUL guidance is visible.');
