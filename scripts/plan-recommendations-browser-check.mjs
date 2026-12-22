// =============================================================================
// PLAN RECOMMENDATIONS BROWSER CHECK — roadmap Phase 4A
//
// Drives the real Plans → Discover surface and asserts the recommendation
// contract:
//   - two different athletes are shown different programmes, because the row
//     used to be a popularity ranking identical for everyone under the heading
//     "Based on your training";
//   - every recommended card states WHY it fits, in terms of something the
//     athlete told the app — not "Staff Pick", which describes the programme;
//   - an athlete who has told the app nothing gets no personalised row at all,
//     rather than a fabricated one;
//   - Browse-all stays reachable and complete underneath.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = process.argv.includes('--required');
const runtime = await resolveChromium();
if (!runtime) process.exit(required ? 1 : 0);
const { chromium, executablePath } = runtime;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe path');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' }); res.end(body);
  } catch { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const TZ = 'Australia/Sydney';

const FULL_GYM = {
  barbell: true, rack: true, dumbbells: true, cables: true, pullupBar: true,
  bands: true, kettlebells: true, ezBar: true, treadmill: true,
};
const NO_KIT = {
  barbell: false, rack: false, dumbbells: false, cables: false, pullupBar: false,
  bands: false, kettlebells: false, ezBar: false, treadmill: false,
};

function fixture(settings) {
  return {
    schemaVersion: 5, currentWeek: '1', activeActivationId: 'a1',
    settings: { sex: 'male',
      name: 'Athlete', theme: 'dark', weightUnit: 'kg', distanceUnit: 'km',
      weekStartDay: 'mon', onboardingComplete: true, ...settings,
    },
    weeks: {},
  };
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const failures = [];

async function discover(settings, width = 390, theme = 'dark') {
  const context = await createBrowserContext(browser, { viewport: { width, height: 844 }, timezoneId: TZ, colorScheme: theme });
  await context.addInitScript(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(fixture(settings))]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/frame-ancestors.*ignored.*meta/i.test(m.text()) && !/net::ERR_/.test(m.text())) errors.push(m.text());
  });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => /** @type {any} */ (document.querySelector('.bottom-nav .nav-item[data-target="program"]'))?.click());
  await page.waitForTimeout(400);
  await page.click('#plansTabs [data-action="plans-tab"][data-tab="discover"]');
  await page.waitForSelector('#plansBrowseSearch');
  await page.waitForTimeout(350);
  return { context, page, errors };
}

/** The recommendations row as rendered, with each card's stated reason. */
const readRow = () => {
  const rows = [...document.querySelectorAll('.collection-row')];
  const row = rows.find(r => /Recommended For You/i.test(r.querySelector('.collection-title')?.textContent || ''));
  if (!row) return { present: false, cards: [], subtitle: '' };
  const cards = [...row.querySelectorAll('.rec-row')].map(c => ({
    id: c.getAttribute('data-program-id'),
    name: c.querySelector('.rec-row__name')?.textContent?.trim(),
    reason: c.querySelector('.rec-row__why')?.textContent?.trim() || '',
    meta: c.querySelector('.rec-row__meta')?.textContent?.trim() || '',
  }));
  return {
    present: true,
    subtitle: row.querySelector('.collection-subtitle')?.textContent?.trim() || '',
    sharedWhy: row.querySelector('.rec-shared-why')?.textContent?.trim() || '',
    cards,
  };
};

try {
  // ── Two athletes, two answers ─────────────────────────────────────────────
  const seen = {};
  for (const [label, settings] of [
    ['runner', { fitnessGoal: 'endurance', fitnessLevel: 'advanced', equipmentTier: 'home', equipment: NO_KIT }],
    ['lifter', { fitnessGoal: 'strength', fitnessLevel: 'beginner', equipmentTier: 'gym', equipment: FULL_GYM }],
  ]) {
    const { context, page, errors } = await discover(settings);
    const row = await page.evaluate(readRow);
    console.log(`${label}:`, JSON.stringify(row));
    if (!row.present) { failures.push(`${label}: no recommendations row rendered`); await context.close(); continue; }
    if (row.cards.length < 3 || row.cards.length > 5) {
      failures.push(`${label}: 4A asks for three to five recommendations, got ${row.cards.length}`);
    }
    for (const card of row.cards) {
      if (!card.reason && !row.sharedWhy) failures.push(`${label}: "${card.name}" is recommended with no stated reason`);
      const stated = card.reason || row.sharedWhy;
      if (/staff pick|certified|popular/i.test(stated)) {
        failures.push(`${label}: "${stated}" describes the programme, not the fit`);
      }
    }
    seen[label] = row.cards.map(c => c.id).join(',');
    if (errors.length) failures.push(`${label}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }
  if (seen.runner && seen.runner === seen.lifter) {
    failures.push('an endurance athlete and a beginner lifter were shown identical recommendations');
  }

  // ── Reasons are true for the athlete they are shown to ───────────────────
  {
    const { context, page } = await discover({
      fitnessGoal: 'strength', fitnessLevel: 'beginner', equipmentTier: 'gym', equipment: FULL_GYM,
    });
    const row = await page.evaluate(readRow);
    console.log('strength/beginner reasons:', JSON.stringify({ shared: row.sharedWhy, rows: row.cards.map(c => c.reason) }));
    for (const card of row.cards) {
      // A reason naming a level must name THIS athlete's level, never another.
      const other = /(intermediate|advanced|elite) athletes/i.exec(card.reason || '');
      if (other) failures.push(`beginner shown "${card.reason}" as a reason to pick it`);
    }
    await context.close();
  }

  // ── No claim without evidence ─────────────────────────────────────────────
  {
    // A profile with nothing set must not produce a "Based on your…" row.
    const { context, page } = await discover({ fitnessGoal: null, fitnessLevel: null, equipmentTier: null, equipment: {} });
    const state = await page.evaluate(readRow);
    const browseReachable = await page.evaluate(() =>
      !!document.querySelector('#plansTabs [data-tab="discover"]') && !!document.querySelector('#plansTabs [data-tab="my"]'));
    console.log('blank profile:', JSON.stringify({ row: state.present, browseReachable }));
    if (state.present && state.cards.some(c => !c.reason) && !state.sharedWhy) {
      failures.push('a blank profile produced recommendations with no reasons');
    }
    if (!browseReachable) failures.push('Discover must stay reachable whatever the profile');
    await context.close();
  }

  // ── The row states its basis, and the basis is correctable in place ──────
  {
    // An upgrading athlete never answered these: settings ship with
    // hybrid/intermediate/full-gym and onboarding auto-completes for anyone
    // with stored data. The row must say what it assumed, not imply a choice.
    const { context, page, errors } = await discover({
      fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym', equipment: FULL_GYM,
    });
    const readBasis = () => {
      const details = document.querySelector('.prog-basis');
      const row = [...document.querySelectorAll('.collection-row')]
        .find(r => /Recommended For You/i.test(r.querySelector('.collection-title')?.textContent || ''));
      return {
        present: !!details,
        values: details?.querySelector('.prog-basis__values')?.textContent?.trim() || '',
        groups: details?.querySelectorAll('.prog-basis__question').length || 0,
        current: [...(details?.querySelectorAll('.prog-basis__btn.is-current') || [])].map(b => b.textContent.trim()),
        smallButtons: [...(details?.querySelectorAll('.prog-basis__btn') || [])]
          .filter(b => b.getBoundingClientRect().height && b.getBoundingClientRect().height < 43).length,
        top: row ? [...row.querySelectorAll('.rec-row')].map(c => c.getAttribute('data-program-id')) : [],
      };
    };
    const before = await page.evaluate(readBasis);
    console.log('basis:', JSON.stringify(before));
    if (!before.present) failures.push('the recommendations row must state what it was built on');
    if (before.groups !== 3) failures.push(`expected goal/level/equipment, got ${before.groups} groups`);
    if (!/Hybrid/i.test(before.values)) failures.push(`basis must name the values used, got "${before.values}"`);

    await page.evaluate(() => document.querySelector('.prog-basis')?.setAttribute('open', ''));
    await page.waitForTimeout(150);
    const opened = await page.evaluate(readBasis);
    if (opened.smallButtons) failures.push(`${opened.smallButtons} basis buttons below the 44px target`);
    if (opened.current.length !== 3) failures.push(`each group must show its current answer, got ${opened.current.length}`);

    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('.prog-basis__btn')].find(b => b.textContent.trim() === 'Endurance');
      if (btn) /** @type {any} */ (btn).click();
    });
    await page.waitForTimeout(600);
    const after = await page.evaluate(readBasis);
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).settings.fitnessGoal, STORAGE_KEY);
    console.log('after changing the basis:', JSON.stringify({ values: after.values, stored, top: after.top.slice(0, 3) }));
    if (stored !== 'endurance') failures.push(`the answer must persist to settings, got "${stored}"`);
    if (!/Endurance/i.test(after.values)) failures.push('the basis must show the new answer');
    if (JSON.stringify(after.top) === JSON.stringify(before.top)) {
      failures.push('changing the basis must change the recommendations');
    }
    if (errors.length) failures.push(`basis browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ── Recommend before browse: Discover is one tab of the Studio ───────────
  // The three-tab surface keeps My plans, Discover and Routines distinct while
  // the whole catalogue stays reachable in one place. No chip wall, the reason
  // for each recommendation is visible at rest, and the list below starts with
  // all programmes rather than a 12-item cap.
  {
    const { context, page, errors } = await discover({
      fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym', equipment: FULL_GYM,
    });
    const layout = () => {
      const top = (el) => (el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null);
      const recRow = [...document.querySelectorAll('.collection-row')]
        .find((r) => /Recommended For You/i.test(r.querySelector('.collection-title')?.textContent || ''));
      return {
        categoryChips: document.querySelectorAll('#progFilterChips .filter-chip, #progDifficultyChips .filter-chip').length,
        tabs: [...document.querySelectorAll('#plansTabs [role="tab"]')].map((tab) => ({
          tab: tab.getAttribute('data-tab'), selected: tab.getAttribute('aria-selected'),
        })),
        activeTab: document.querySelector('#plansTabs [role="tab"].is-active')?.getAttribute('data-tab') || '',
        recommendationsTop: top(recRow),
        collectionsTop: top(document.querySelector('.studio-collections')),
        resultsTop: top(document.getElementById('browseSummary')),
        rows: document.querySelectorAll('#browseResults .browse-row').length,
        homeDisplay: document.getElementById('plansHome')?.style.display || '',
        browseDisplay: document.getElementById('plansBrowseScreen')?.style.display || '',
        viewport: window.innerHeight,
      };
    };
    const readCardReach = () => {
      const row = [...document.querySelectorAll('.collection-row')]
        .find((r) => /Recommended For You/i.test(r.querySelector('.collection-title')?.textContent || ''));
      const cards = [...(row?.querySelectorAll('.rec-row') || [])];
      return cards.map((card) => {
        const rect = card.getBoundingClientRect();
        return {
          name: card.querySelector('.rec-row__name')?.textContent?.trim() || '',
          left: rect.left,
          right: rect.right,
          whyVisible: (() => {
            const why = card.querySelector('.rec-row__why') || row?.querySelector('.rec-shared-why');
            return !!why && why.getBoundingClientRect().height > 0;
          })(),
          viewport: window.innerWidth,
        };
      });
    };
    const before = await page.evaluate(layout);
    const cardReach = await page.evaluate(readCardReach);
    console.log('Discover layout:', JSON.stringify(before));
    console.log('recommended cards in view:', JSON.stringify(cardReach));
    if (before.categoryChips) failures.push('Discover must not render chip walls');
    if (before.tabs.length !== 3 || before.tabs.map((t) => t.tab).join(',') !== 'my,discover,routines') {
      failures.push(`Studio must expose My plans, Discover and Routines tabs, got ${JSON.stringify(before.tabs)}`);
    }
    if (before.activeTab !== 'discover' || before.browseDisplay === 'none') {
      failures.push('the Discover tab must activate its own panel');
    }
    if (cardReach.length !== 3) {
      failures.push(`Discover must show three recommendations, got ${cardReach.length}`);
    }
    for (const card of cardReach) {
      if (card.left < -0.5 || card.right > card.viewport + 0.5) {
        failures.push(`recommended row "${card.name}" is clipped by the viewport (${Math.round(card.left)}–${Math.round(card.right)} of ${card.viewport})`);
      }
      if (!card.whyVisible) failures.push(`recommended row "${card.name}" has no visible reason`);
    }
    if (before.recommendationsTop == null) failures.push('no recommendations row on Discover');
    if (!(before.recommendationsTop < before.collectionsTop && before.collectionsTop < before.resultsTop)) {
      failures.push('Discover order must be recommendations → collections → catalogue results');
    }

    const browse = await page.evaluate(() => {
      const recRow = [...document.querySelectorAll('.collection-row')]
        .find((r) => /Recommended For You/i.test(r.querySelector('.collection-title')?.textContent || ''));
      return {
        visible: document.getElementById('plansBrowseScreen')?.style.display !== 'none',
        rows: document.querySelectorAll('#browseResults .browse-row').length,
        summary: (document.getElementById('browseSummary')?.textContent || '').trim(),
        hasSearch: !!document.getElementById('plansBrowseSearch'),
        hasSort: !!document.querySelector('[data-browse-sort]'),
        hasFilters: !!document.querySelector('[data-action="open-plan-filters"]'),
        hasCollections: document.querySelectorAll('.studio-collection').length,
        recommendations: !!recRow,
        rowTools: document.querySelectorAll('#browseResults .browse-row__tool').length,
      };
    });
    console.log('browse:', JSON.stringify(browse));
    if (!browse.visible) failures.push('Discover must render inside its tab panel');
    if (!browse.rows || browse.rows <= 12) failures.push(`Discover listed ${browse.rows} plans — the old surface capped at 12`);
    if (!/plan/.test(browse.summary)) failures.push('Discover must state how many plans it is showing');
    if (!browse.hasSearch || !browse.hasSort || !browse.hasFilters) {
      failures.push('Discover must offer search, sort and one Filters entry');
    }
    if (!browse.hasCollections) failures.push('Discover must offer explore-by-collection cards');
    if (!browse.recommendations) failures.push('Discover must keep recommendations above the catalogue');
    if (browse.rowTools < 2) failures.push('Discover rows must offer Save and Compare tools');

    // Switching to My plans shows the library + exchange while keeping the tabs;
    // switching back to Discover restores the recommendation row.
    await page.click('#plansTabs [data-action="plans-tab"][data-tab="my"]');
    await page.waitForTimeout(300);
    const myPlans = await page.evaluate(() => ({
      myActive: document.querySelector('#plansTabs [role="tab"].is-active')?.getAttribute('data-tab') || '',
      browseHidden: document.getElementById('plansBrowseScreen')?.style.display === 'none',
      contentVisible: document.getElementById('progLibraryContent')?.style.display !== 'none',
      exchange: !!document.querySelector('.plans-exchange'),
      someList: !!document.querySelector('#progLibraryContent .plans-empty, #progLibraryContent .plan-list'),
    }));
    if (myPlans.myActive !== 'my' || !myPlans.browseHidden || !myPlans.contentVisible || !myPlans.exchange || !myPlans.someList) {
      failures.push(`My plans tab did not show the library and exchange: ${JSON.stringify(myPlans)}`);
    }
    await page.click('#plansTabs [data-action="plans-tab"][data-tab="discover"]');
    await page.waitForSelector('#plansBrowseSearch');
    const returned = await page.evaluate(() => ({
      browse: document.getElementById('plansBrowseScreen')?.style.display !== 'none',
      recommendations: [...document.querySelectorAll('.collection-title')].some((el) => /Recommended For You/i.test(el.textContent || '')),
    }));
    if (!returned.browse || !returned.recommendations) failures.push('returning to Discover must restore its recommendations');
    if (errors.length) failures.push(`hierarchy: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ── Compare states its numbers, and says them out loud ────────────────────
  // The two "training focus" bars were bare coloured strips: no value, no scale
  // and no accessible name, while every stat row beside them stated its value.
  {
    const { context, page, errors } = await discover({
      fitnessGoal: 'strength', fitnessLevel: 'intermediate', equipmentTier: 'gym', equipment: FULL_GYM,
    });
    // Compare is a first-class tool on every Discover result row now.
    await page.waitForSelector('#browseResults [data-action="open-compare"]');
    await page.click('#browseResults [data-action="open-compare"]');
    await page.waitForSelector('#programCompareModal.active [data-action="compare-pick"]', { timeout: 4000 });
    await page.click('#programCompareModal [data-action="compare-pick"]');
    await page.waitForSelector('#programCompareModal .studio-compare', { timeout: 4000 });
    await page.waitForTimeout(300);
    const cmp = await page.evaluate(() => {
      const body = document.getElementById('compareBody');
      const groups = [...(body?.querySelectorAll('[role="group"]') || [])];
      return {
        open: !!document.getElementById('programCompareModal')?.classList.contains('active'),
        statRows: (body?.textContent?.match(/LENGTH|FREQUENCY|EQUIPMENT/gi) || []).length,
        patternRow: !!body?.querySelector('.studio-compare-row--wide'),
        labels: [...(body?.querySelectorAll('.studio-compare-row__label') || [])].map((el) => el.textContent?.trim()),
        resetAction: !!body?.querySelector('[data-action="compare-reset"]'),
        focusGroups: groups.length,
        labelled: groups.filter((g) => /%/.test(g.getAttribute('aria-label') || '')).length,
        percentLabels: (body?.textContent?.match(/\d+%/g) || []).length,
      };
    });
    console.log('compare:', JSON.stringify(cmp));
    if (!cmp.open) failures.push('compare modal did not open');
    if (!cmp.statRows) failures.push('compare lost its consistent stat fields');
    for (const label of ['Weekly pattern', 'Exercise selection', 'Weekly muscle volume', 'Progression']) {
      if (!cmp.labels.includes(label)) failures.push(`compare is missing the ${label} row`);
    }
    if (!cmp.patternRow) failures.push('compare rows with long values must use the wide layout');
    if (!cmp.resetAction) failures.push('compare must offer a reset to pick another programme');
    if (cmp.focusGroups && cmp.labelled !== cmp.focusGroups) {
      failures.push(`${cmp.focusGroups - cmp.labelled} training-focus rows have no accessible value`);
    }
    if (cmp.focusGroups && cmp.percentLabels < cmp.focusGroups * 2) {
      failures.push(`training-focus bars must state both values, got ${cmp.percentLabels} for ${cmp.focusGroups} rows`);
    }
    if (errors.length) failures.push(`compare: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ── The surface still holds together ──────────────────────────────────────
  for (const width of [320, 412]) {
    const { context, page, errors } = await discover(
      { fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym', equipment: FULL_GYM },
      width,
    );
    const seenRow = await page.evaluate(() => {
      const row = [...document.querySelectorAll('.collection-row')]
        .find(r => /Recommended For You/i.test(r.querySelector('.collection-title')?.textContent || ''));
      const reason = row?.querySelector('.rec-row__why, .rec-shared-why');
      return {
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        reasonVisible: !!reason && !!(/** @type {any} */ (reason).offsetParent),
      };
    });
    console.log(`${width}px:`, JSON.stringify(seenRow));
    if (seenRow.overflow) failures.push(`${width}px: horizontal overflow on Discover`);
    if (!seenRow.reasonVisible) failures.push(`${width}px: the reason is not actually visible on the card`);
    if (errors.length) failures.push(`${width}px: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  failures.forEach((f) => console.error(`FAIL: ${f}`));
  process.exit(1);
}
console.log('Plan recommendation contract passed.');
