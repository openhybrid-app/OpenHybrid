// =============================================================================
// PLANS ACTIVE-PLAN BANNER BROWSER CHECK — roadmap Phase 4A
//
// Drives the real Plans landing and asserts the leading card's contract:
//   - it never advertises a session the athlete has already finished (it read
//     the programme TEMPLATE only, so it said "Today: Push A" over completed
//     work — contradicting Home's Today card);
//   - its action carries the DAY it applies to, so "Continue" cannot open the
//     cockpit on whatever day was last selected there;
//   - the plan percentage appears once, not three times;
//   - the card is keyboard-operable and its action meets the 44px target;
//   - it survives 320–412px and both themes without overflow.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';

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

// A Monday, so "today" is a programmed day in the fixture plan below.
const MONDAY_ISO = '2026-08-03';
const CLOCK = new Date('2026-08-03T09:00:00+10:00').getTime();

const PROGRAM = {
  id: 'custom-banner-check',
  name: 'Banner Check Plan',
  totalWeeks: 8,
  weeklyVolModifiers: { 3: { sets: 3, reps: '5', intensityLabel: 'Work' } },
  days: {
    mon: { title: 'Push A', desc: '', badge: 'PUSH', lifts: ['Bench Press'], runs: 'Rest' },
    tue: { title: 'Rest', desc: '', lifts: [], runs: 'Rest' },
    wed: { title: 'Pull B', desc: '', badge: 'PULL', lifts: ['Barbell Row'], runs: 'Rest' },
    thu: { title: 'Rest', desc: '', lifts: [], runs: 'Rest' },
    fri: { title: 'Legs C', desc: '', badge: 'LEGS', lifts: ['Back Squat'], runs: 'Rest' },
  },
};

const doneSet = () => ({ c: true, w: '80', r: '5' });

function fixture(week) {
  return {
    schemaVersion: 5,
    currentWeek: '3',
    activeActivationId: 'a1',
    activeProgramId: PROGRAM.id,
    customPrograms: [PROGRAM],
    activations: [{
      id: 'a1', programId: PROGRAM.id, startWeek: 3, status: 'active',
      startedAt: '2026-08-03T08:00:00+10:00',
    }],
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    settings: { sex: 'male',
      name: 'Athlete', theme: 'dark', weightUnit: 'kg', distanceUnit: 'km',
      weekStartDay: 'mon', onboardingComplete: true,
      fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym',
    },
    weeks: { '3': { activationId: 'a1', ...week } },
  };
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const failures = [];

async function plans(week, { width = 390, theme = 'dark', state = null } = {}) {
  const context = await createBrowserContext(browser, { viewport: { width, height: 844 }, timezoneId: TZ, colorScheme: theme });
  await context.addInitScript(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(state || fixture(week))]);
  // Pin the clock so "today" is the fixture's Monday whenever this runs — a
  // check that only passes on some weekdays is not a check.
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/frame-ancestors.*ignored.*meta/i.test(m.text()) && !/net::ERR_/.test(m.text())) errors.push(m.text());
  });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => /** @type {any} */ (document.querySelector('.bottom-nav .nav-item[data-target="program"]'))?.click());
  await page.waitForTimeout(700);
  return { context, page, errors };
}

const readBanner = () => {
  const card = document.querySelector('#activeProgBanner .studio-active');
  if (!card) return { present: false };
  const buttons = [...card.querySelectorAll('.studio-active__actions button')];
  const findBtn = (action) => buttons.find((btn) => btn.getAttribute('data-action') === action);
  const primary = findBtn('open-program-detail');
  const edit = findBtn('open-builder') || findBtn('edit-active-program');
  const menu = findBtn('open-plan-menu');
  const text = (card.textContent || '').replace(/\s+/g, ' ').trim();
  const rect = (btn) => {
    if (!btn) return { w: 0, h: 0 };
    const r = btn.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  };
  return {
    present: true,
    state: card.getAttribute('data-plan-state'),
    name: card.querySelector('.studio-active__name')?.textContent?.trim() || '',
    meta: card.querySelector('.studio-active__meta')?.textContent?.replace(/\s+/g, ' ').trim() || '',
    pattern: [...card.querySelectorAll('.studio-active__day')].map((el) => ({
      accessible: el.querySelector('.sr-only')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      day: el.querySelector('.studio-active__slot-day')?.textContent?.trim() || '',
      short: el.querySelector('.studio-active__slot-short')?.textContent?.trim() || '',
      full: el.querySelector('.studio-active__slot-full')?.textContent?.trim() || '',
      classes: el.className,
    })),
    progressPct: card.querySelector('.studio-active__progress strong')?.textContent?.trim() || '',
    progressStatus: card.querySelector('.studio-active__progress span')?.textContent?.trim() || '',
    progressAria: card.querySelector('.studio-active__progressline')?.getAttribute('aria-label') || '',
    progressRole: card.querySelector('.studio-active__progressline')?.getAttribute('role') || '',
    progressNow: card.querySelector('.studio-active__progressline')?.getAttribute('aria-valuenow') || '',
    progressFill: card.querySelector('.studio-active__progressline i')?.style?.width || '',
    durationLabel: card.querySelector('.studio-active__progress-meta span:first-child')?.textContent?.trim() || '',
    durationCaption: card.querySelector('.studio-active__progress-meta span:last-child')?.textContent?.trim() || '',
    stats: [...card.querySelectorAll('.studio-active__stats > span')].map((el) => el.textContent.replace(/\s+/g, ' ').trim()),
    actionCount: buttons.length,
    primaryAction: primary?.getAttribute('data-action') || '',
    primaryLabel: primary?.textContent?.trim() || '',
    editAction: edit?.getAttribute('data-action') || '',
    editLabel: edit?.textContent?.trim() || '',
    menuAction: menu?.getAttribute('data-action') || '',
    primaryRect: rect(primary),
    editRect: rect(edit),
    menuRect: rect(menu),
    startLikeAction: buttons.some((btn) => /^(select-program-workout|start-today-workout|start-empty-workout|resume-workout|start-routine|open-program-workout-picker)$/.test(btn.getAttribute('data-action') || ''))
      || /^(Start|Resume|Continue)\b/i.test(buttons.map((btn) => (btn.textContent || '').trim()).join(' ')),
    pctOccurrences: (text.match(/\d+%/g) || []).length,
    text,
    activeRowsInList: [...document.querySelectorAll('#progLibraryContent .plan-row[data-program-id]')]
      .filter((row) => row.getAttribute('data-program-id') === card.closest('#activeProgBanner')?.querySelector('[data-program-id]')?.getAttribute('data-program-id')).length,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  };
};

try {
  // ── Untouched Monday: the hero describes the active programme as a hub, not
  //    a second Start button, and every visible name comes from real data. ───
  {
    const { context, page, errors } = await plans({});
    const b = await page.evaluate(readBanner);
    console.log('untouched:', JSON.stringify(b));
    if (!b.present) failures.push('no active-programme focal card rendered for an active plan');
    if (b.state !== 'today') failures.push(`expected state "today", got "${b.state}"`);
    if (b.name !== 'Banner Check Plan') failures.push(`expected the active plan name, got "${b.name}"`);
    if (b.durationLabel !== 'Week 3 of 8') failures.push(`the current week must lead duration, got "${b.durationLabel}"`);
    if (b.meta.includes('Week 3 of 8')) failures.push(`the current week should not be duplicated in meta, got "${b.meta}"`);
    if (b.progressPct !== '25%') failures.push(`expected 25% duration elapsed, got "${b.progressPct}"`);
    if (b.progressStatus !== 'elapsed') failures.push(`expected elapsed status beside percentage, got "${b.progressStatus}"`);
    if (b.progressRole !== 'progressbar' || b.progressNow !== '25' || b.progressFill !== '25%') {
      failures.push(`duration bar must expose a 25% progressbar, got ${b.progressRole}/${b.progressNow}/${b.progressFill}`);
    }
    if (!/25% elapsed.*2 of 8 weeks finished/.test(b.progressAria) || b.durationLabel !== 'Week 3 of 8'
      || b.durationCaption !== '2 of 8 weeks finished') {
      failures.push(`duration progress must name elapsed % and weeks finished (${b.progressAria} / ${b.durationLabel} / ${b.durationCaption})`);
    }
    if (b.pctOccurrences !== 1) failures.push(`the untouched hero has ${b.pctOccurrences} percentage values, expected only duration 25%`);
    if (!b.stats.some((line) => /Programme adherence/.test(line) && /No sessions due yet/.test(line))) {
      failures.push(`programme adherence must be distinct from this week, stats: ${b.stats.join(' | ')}`);
    }
    if (!b.stats.some((line) => /0 of 3 sessions finished this week/.test(line))) failures.push(`this week's real finish completion is missing, stats: ${b.stats.join(' | ')}`);
    if (!b.stats.some((line) => /Ends after Week 8/.test(line))) failures.push(`next milestone is missing, stats: ${b.stats.join(' | ')}`);
    if (b.stats.length !== 3 || /barbell|bench/i.test(b.stats.join(' ')) || /Equipment/i.test(b.text)) {
      failures.push(`equipment detail must live on the programme detail, not the active hero (stats: ${b.stats.join(' | ')})`);
    }
    if (b.pattern.length !== 7) failures.push(`weekly pattern should expose 7 days, got ${b.pattern.length}`);
    const mon = b.pattern[0] || {};
    const tue = b.pattern[1] || {};
    const wed = b.pattern[2] || {};
    if (mon.day !== 'Mon' || mon.short !== 'Push A' || !/Monday: Push A — today/.test(mon.accessible) || !/is-today/.test(mon.classes)) {
      failures.push(`Monday schedule slot is missing its real title/today state: ${JSON.stringify(mon)}`);
    }
    if (tue.short !== 'Rest' || !/Tuesday: Rest — rest day/.test(tue.accessible) || !/is-rest/.test(tue.classes)) {
      failures.push(`Tuesday should be a quiet Rest slot with an accessible label: ${JSON.stringify(tue)}`);
    }
    if (wed.day !== 'Wed' || wed.short !== 'Pull B' || !/Wednesday: Pull B — planned/.test(wed.accessible)) {
      failures.push(`Wednesday schedule slot is missing Pull B: ${JSON.stringify(wed)}`);
    }
    if (b.primaryAction !== 'open-program-detail' || !/View programme/i.test(b.primaryLabel)) {
      failures.push(`the focal action must open the programme detail, got "${b.primaryAction}" / "${b.primaryLabel}"`);
    }
    if (b.editAction !== 'open-builder') failures.push(`custom plan should offer Edit plan, got "${b.editAction}"`);
    if (b.menuAction !== 'open-plan-menu') failures.push('active programme hero is missing its overflow actions');
    if (b.startLikeAction) failures.push('the Plans hero must not duplicate a Start/Resume action owned by Home/Train');
    if (b.primaryRect.h < 44) failures.push(`the programme action renders at ${b.primaryRect.h}px, under the 44px target`);
    if (b.editRect.h < 44) failures.push(`Edit plan renders at ${b.editRect.h}px, under 44px`);
    if (b.menuRect.h < 44 || b.menuRect.w < 44) failures.push(`overflow menu renders at ${b.menuRect.w}×${b.menuRect.h}px, under 44px`);
    if (b.activeRowsInList !== 0) failures.push('the active programme is duplicated as a second row in the plan list');
    if (errors.length) failures.push(`untouched: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ── Profile's Current Program card shares the canonical duration owner for
  //    both catalog and custom active programmes ─────────────────────────────
  {
    const builtInState = fixture({});
    builtInState.activeProgramId = 'hybrid_strength_5k';
    builtInState.activations = [{
      id: 'a1', programId: 'hybrid_strength_5k', startWeek: 3, status: 'active',
      startedAt: '2026-08-03T08:00:00+10:00',
    }];
    const scenarios = [
      {
        label: 'catalog plan', state: builtInState, name: 'Hybrid Strength & 5K Builder',
        meta: /Week 3 of 12 · 17% elapsed · Intermediate/, pct: '17',
        aria: /17% elapsed.*2 of 12 weeks finished/,
      },
      {
        label: 'custom plan', state: fixture({}), name: 'Banner Check Plan',
        meta: /Week 3 of 8 · 25% elapsed · Intermediate/, pct: '25',
        aria: /25% elapsed.*2 of 8 weeks finished/,
      },
    ];
    for (const scenario of scenarios) {
      const { context, page, errors } = await plans({}, { state: scenario.state });
      await page.evaluate(() => { location.hash = '#/settings/profile'; });
      await page.waitForSelector('#settingsProfilePanel.active #settingsProfileContent .profile-active-program');
      const card = await page.evaluate(() => {
        const el = document.querySelector('#settingsProfileContent .profile-active-program');
        const bar = el?.querySelector('.profile-active-prog-bar');
        const fill = el?.querySelector('.profile-active-prog-fill');
        return {
          name: el?.querySelector('.profile-active-prog-name')?.textContent?.trim() || '',
          meta: el?.querySelector('.profile-active-prog-meta')?.textContent?.replace(/\s+/g, ' ').trim() || '',
          role: bar?.getAttribute('role') || '',
          now: bar?.getAttribute('aria-valuenow') || '',
          aria: bar?.getAttribute('aria-label') || '',
          fill: fill?.style?.width || '',
          sectionTitle: el?.closest('.profile-section')?.querySelector('.profile-section-title')?.textContent?.trim() || '',
        };
      });
      console.log(`profile card (${scenario.label}):`, JSON.stringify(card));
      if (card.name !== scenario.name) failures.push(`Profile ${scenario.label} card did not name the active plan: ${card.name}`);
      if (!scenario.meta.test(card.meta)) {
        failures.push(`Profile ${scenario.label} card must use the shared duration percentage/label, got "${card.meta}"`);
      }
      if (card.role !== 'progressbar' || card.now !== scenario.pct || card.fill !== `${scenario.pct}%`
        || !scenario.aria.test(card.aria)) {
        failures.push(`Profile ${scenario.label} card progressbar must match My Plans duration (${card.role}/${card.now}/${card.fill}/${card.aria})`);
      }
      if (card.sectionTitle !== 'Current Program') failures.push(`Profile ${scenario.label} Current Program section is missing: "${card.sectionTitle}"`);
      if (errors.length) failures.push(`profile card (${scenario.label}): browser errors: ${errors.join(' | ')}`);
      await context.close();
    }
  }

  // ── A finished session moves this week's count and never adds a Start CTA ─
  {
    const { context, page, errors } = await plans({
      dates: { mon: MONDAY_ISO },
      lifts: { mon: { 'Bench Press': [doneSet(), doneSet(), doneSet()] } },
      sessionStatus: { mon: 'finished' },
    });
    const b = await page.evaluate(readBanner);
    console.log('finished today:', JSON.stringify(b));
    if (b.state !== 'today_done') failures.push(`a finished session must read as done, got "${b.state}"`);
    if (!b.stats.some((line) => /Programme adherence/.test(line) && /100% · 1 of 1 session logged/.test(line))) {
      failures.push(`programme adherence did not move with the logged planned session, stats: ${b.stats.join(' | ')}`);
    }
    if (!b.stats.some((line) => /1 of 3 sessions finished this week/.test(line))) failures.push(`week session completion did not move, stats: ${b.stats.join(' | ')}`);
    if (!/is-complete/.test(b.pattern[0]?.classes || '') || !/completed/.test(b.pattern[0]?.accessible || '')) {
      failures.push(`finished Monday schedule slot must show its completed state: ${JSON.stringify(b.pattern[0])}`);
    }
    if (b.startLikeAction) failures.push('a finished session must not add a competing Start action');
    if (b.primaryAction !== 'open-program-detail') failures.push('View programme stays the focal action after a session');
    if (errors.length) failures.push(`finished: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ── Part-logged work is reflected as in-progress; continuing a workout is
  //    Home/Train's job, while Plans still opens the programme detail. ───────
  {
    const { context, page, errors } = await plans({
      dates: { mon: MONDAY_ISO },
      lifts: { mon: { 'Bench Press': [doneSet()] } },
    });
    const b = await page.evaluate(readBanner);
    console.log('part-logged:', JSON.stringify(b));
    if (b.state !== 'in_progress') failures.push(`part-logged work must read as in progress, got "${b.state}"`);
    if (b.startLikeAction) failures.push('in-progress hero must leave Resume to Home/Train');
    await page.click('#activeProgBanner .studio-active__actions [data-action="open-program-detail"]');
    await page.waitForTimeout(500);
    const detailOpen = await page.evaluate(() => ({
      detail: document.getElementById('programDetailScreen')?.style.display || '',
      library: document.getElementById('programLibraryScreen')?.style.display || '',
      title: document.querySelector('#programDetailScreen .plan-head')?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 80) || '',
    }));
    if (detailOpen.detail !== 'block' || detailOpen.library !== 'none') failures.push('View programme did not open the programme detail');
    if (!/Banner Check Plan/.test(detailOpen.title)) failures.push(`detail did not render the active plan: ${detailOpen.title}`);
    if (errors.length) failures.push(`resume: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ── Keyboard: the focal action opens the programme detail on Enter ────────
  {
    const { context, page, errors } = await plans({});
    await page.focus('#activeProgBanner .studio-active__actions [data-action="open-program-detail"]');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    const opened = await page.evaluate(() => ({
      detail: document.getElementById('programDetailScreen')?.style.display || '',
      library: document.getElementById('programLibraryScreen')?.style.display || '',
    }));
    console.log('keyboard open:', JSON.stringify(opened));
    if (opened.detail !== 'block') failures.push('Enter on View programme did not open the plan detail');
    if (errors.length) failures.push(`keyboard: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ── ST4: the Plans home gear opens the Equipment owner ───────────────────
  {
    const { context, page, errors } = await plans({});
    const gear = await page.$('#plansHome [data-action="open-settings"][data-page="once.equipment"]');
    if (!gear) failures.push('Plans has no equipment settings link');
    else {
      await gear.click();
      await page.waitForSelector('#settingsOverlay.active', { timeout: 4000 }).catch(() => {});
      const opened = await page.evaluate(() => ({
        active: document.getElementById('settingsOverlay')?.classList.contains('active') || false,
        hash: location.hash,
        text: document.getElementById('settingsPanel')?.textContent?.replace(/\s+/g, ' ') || '',
      }));
      if (!opened.active) failures.push('the Plans gear did not open Settings');
      if (opened.hash !== '#/settings/equipment') failures.push(`the Plans gear opened ${opened.hash}, not Equipment`);
      if (!/Equipment/.test(opened.text)) failures.push('the Equipment page did not render');
    }
    if (errors.length) failures.push(`plans gear: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // ── Holds together at both edges of the viewport range, in both themes ───
  for (const [width, theme] of [[320, 'dark'], [412, 'light']]) {
    const { context, page, errors } = await plans({
      dates: { mon: MONDAY_ISO },
      lifts: { mon: { 'Bench Press': [doneSet(), doneSet(), doneSet()] } },
      sessionStatus: { mon: 'finished' },
    }, { width: /** @type {number} */ (width), theme: /** @type {any} */ (theme) });
    const b = await page.evaluate(readBanner);
    const visible = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('#activeProgBanner .studio-active__actions button')];
      const title = document.querySelector('#activeProgBanner .studio-active__name');
      const card = document.querySelector('#activeProgBanner .studio-active');
      const cardRect = card?.getBoundingClientRect();
      return {
        allButtonsVisible: buttons.every((btn) => {
          const r = btn.getBoundingClientRect();
          return r.width > 0 && r.height >= 44 && r.left >= (cardRect?.left || 0) - 1 && r.right <= (cardRect?.right || 1) + 1;
        }),
        titleClipped: !!title && title.scrollWidth > title.clientWidth + 1,
        patternVisible: document.querySelectorAll('#activeProgBanner .studio-active__day').length === 7,
        shortLabelsFit: [...document.querySelectorAll('#activeProgBanner .studio-active__slot-short')].every((el) => el.scrollWidth <= el.clientWidth + 1),
      };
    });
    console.log(`${width}px/${theme}:`, JSON.stringify({ ...visible, overflow: b.overflow, pct: b.pctOccurrences }));
    if (b.overflow) failures.push(`${width}px/${theme}: horizontal overflow on the Plans landing`);
    if (!visible.allButtonsVisible) failures.push(`${width}px/${theme}: an active-programme action is invisible, clipped or under 44px`);
    if (visible.titleClipped) failures.push(`${width}px/${theme}: the programme title clips horizontally instead of wrapping`);
    if (!visible.patternVisible) failures.push(`${width}px/${theme}: the weekly pattern is missing`);
    if (!visible.shortLabelsFit) failures.push(`${width}px/${theme}: a compact schedule label overflows its column`);
    if (b.pctOccurrences !== 2) failures.push(`${width}px/${theme}: expected distinct duration 25% and adherence 100%, not ${b.pctOccurrences} percentages`);
    if (errors.length) failures.push(`${width}px/${theme}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // The hero keeps its hierarchy and content inside the card at 200% text.
  {
    const { context, page, errors } = await plans({}, { width: 320 });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    const zoom = await page.evaluate(() => {
      const card = document.querySelector('#activeProgBanner .studio-active');
      const cardRect = card?.getBoundingClientRect();
      const name = document.querySelector('#activeProgBanner .studio-active__name')?.getBoundingClientRect();
      const progress = document.querySelector('#activeProgBanner .studio-active__progress')?.getBoundingClientRect();
      const buttons = [...document.querySelectorAll('#activeProgBanner .studio-active__actions button')];
      const pattern = [...document.querySelectorAll('#activeProgBanner .studio-active__day')];
      return {
        cardLeft: cardRect?.left || 0,
        cardRight: cardRect?.right || 0,
        nameLeft: name?.left || 0,
        nameRight: name?.right || 0,
        nameBottom: name?.bottom || 0,
        progressLeft: progress?.left || 0,
        progressRight: progress?.right || 0,
        progressTop: progress?.top || 0,
        buttonsInside: buttons.every((btn) => {
          const r = btn.getBoundingClientRect();
          return r.left >= (cardRect?.left || 0) - 1 && r.right <= (cardRect?.right || 1) + 1 && r.height >= 44;
        }),
        patternInside: pattern.every((el) => {
          const r = el.getBoundingClientRect();
          return r.left >= (cardRect?.left || 0) - 1 && r.right <= (cardRect?.right || 1) + 1;
        }),
        stackedFullTitles: pattern.every((el) => {
          const full = el.querySelector('.studio-active__slot-full');
          const short = el.querySelector('.studio-active__slot-short');
          const fullStyle = full ? getComputedStyle(full) : null;
          const shortStyle = short ? getComputedStyle(short) : null;
          return !!full && fullStyle?.display !== 'none' && full.getBoundingClientRect().height > 0
            && fullStyle?.whiteSpace !== 'nowrap' && !!short && shortStyle?.display === 'none';
        }),
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    });
    console.log('320px/200% text:', JSON.stringify(zoom));
    if (zoom.overflow) failures.push('320px/200% text: horizontal overflow on the Plans landing');
    if (zoom.nameLeft < zoom.cardLeft - 1 || zoom.nameRight > zoom.cardRight + 1) failures.push('320px/200%: programme name escapes the card');
    if (zoom.progressLeft < zoom.cardLeft - 1 || zoom.progressRight > zoom.cardRight + 1) failures.push('320px/200%: progress escapes the card');
    if (zoom.progressTop < zoom.nameBottom - 2 && zoom.progressLeft < zoom.nameRight - 1) failures.push('320px/200%: progress overlaps the programme name');
    if (!zoom.buttonsInside) failures.push('320px/200%: an active-programme action overflows the card or drops under 44px');
    if (!zoom.patternInside) failures.push('320px/200%: a weekly pattern row overflows the card');
    if (!zoom.stackedFullTitles) failures.push('320px/200%: the schedule must switch to a stacked list with full session titles');
    if (errors.length) failures.push(`320px/200% text: browser errors: ${errors.join(' | ')}`);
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
console.log('Plans active-plan banner contract passed.');
