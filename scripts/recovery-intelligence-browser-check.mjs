// =============================================================================
// RECOVERY + TRAINING LOAD + HOME/TRAIN INTEGRATION BROWSER CHECK
//
// Redesigned 2026-12-16. Drives the real Progress/Home/Train surfaces over the
// shared synthetic fixture (scripts/lib/ux-redesign-fixture.mjs):
//   • Recovery overview: compact editorial readiness summary + range indicator
//     + trend chart, human metric rows with sparklines and drilldowns, no old
//     Overview/Stats tabs, no technical pills or ordinal percentages;
//   • Training load detail: charts, comparison, duration mix, muscle exposure
//     and disclosures rather than numeric tables;
//   • Home compact brief for normal/reduced recovery and quiet no-wearable case;
//   • Train Preparation recovery context (open only when meaningful);
//   • stale, conflicting and empty states stay honest;
//   • 320/200%, 390 Light and 412 dark: no overflow, 44px controls, no errors.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildUxFixture, TODAY } from './lib/ux-redesign-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

const failures = [];
const check = (condition, label) => { if (!condition) failures.push(label); };
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function openContext(scenario, { width = 390, height = 900, theme = 'dark', scale = 1 } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, timezoneId: 'Australia/Sydney', colorScheme: theme,
  });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), ['hybrid_engine_v2_state', JSON.stringify(buildUxFixture(scenario, { theme }))]);
  await context.addInitScript(pinClock, Date.parse(`${TODAY}T09:00:00+11:00`));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/frame-ancestors.*ignored.*meta/i.test(message.text()) && !/net::ERR_/.test(message.text())) errors.push(message.text());
  });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  if (scale === 2) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  return { context, page, errors };
}

async function openAnalytics(page, context, entity = '') {
  await page.evaluate(([ctx, ent]) => {
    const button = document.createElement('button');
    button.setAttribute('data-action', 'open-analytics');
    button.setAttribute('data-context', ctx);
    if (ent) { button.setAttribute('data-entity', ent); button.setAttribute('data-entity-name', ent); }
    button.style.display = 'none';
    document.body.appendChild(button);
    button.click();
    button.remove();
  }, [context, entity]);
}

const geometry = () => {
  const root = document.querySelector('#view-analytics .analytics-section.active');
  const small = [...(root?.querySelectorAll('button') || [])].filter((button) => {
    const box = button.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && box.height < 43.5;
  }).length;
  return {
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    small,
    text: (root?.innerText || '').replace(/\s+/g, ' ').trim(),
    height: Math.round(root?.getBoundingClientRect().height || 0),
  };
};

try {
  // Matrix: reduced recovery at 320@200%, 390 Light and 412 dark.
  for (const [width, theme, scale] of [[320, 'dark', 2], [390, 'light', 1], [412, 'dark', 1]]) {
    const { context, page, errors } = await openContext('reduced', { width, theme, scale });
    await openAnalytics(page, 'recovery');
    await page.waitForSelector('#analytics-recovery.active');
    await page.waitForSelector('#readinessDashboard');
    await page.waitForSelector('#recoverySignalCards');
    await page.waitForSelector('#hybridLoadOverview');
    const label = `${width}px${scale === 2 ? '/200%' : ''}/${theme}`;
    const view = await page.evaluate(geometry);
    console.log(`Recovery ${label}:`, JSON.stringify({ height: view.height, overflow: view.overflow, small: view.small, text: view.text.slice(0, 130) }));
    check(view.text.includes('Recovery') && view.text.includes('Today'), `${label}: Recovery heading/date missing`);
    check(/48\s*\/ 100/.test(view.text) && /Low/.test(view.text), `${label}: compact readiness value/status missing`);
    check(!view.text.includes('Overview') && !view.text.includes('Stats'), `${label}: old Overview/Stats tabs still present`);
    check(!/Limiting|sustained|High evidence confidence|Personal baselines|Practical implications|2026-\d\d-\d\d/.test(view.text), `${label}: rejected technical copy remains`);
    check(/Below usual for 3 days/i.test(view.text), `${label}: human baseline language missing`);
    check(/Keep today at planned volume|below usual/.test(view.text), `${label}: practical sentence missing`);
    check(/Your usual range/i.test(view.text) && /Training load/i.test(view.text), `${label}: sections missing`);
    check(/shown on their own terms, never as one combined score/i.test(view.text), `${label}: distinct load disclaimer missing`);
    check(!view.overflow, `${label}: horizontal overflow`);
    check(view.small === 0, `${label}: controls below 44px`);
    const structure = await page.evaluate(() => ({
      range: !!document.querySelector('#readinessDashboard .rc-range[role="img"]'),
      trend: document.querySelectorAll('#readinessDashboard .rc-trend-chart svg path').length,
      metrics: document.querySelectorAll('#recoverySignalCards .rc-metric').length,
      sparks: document.querySelectorAll('#recoverySignalCards .rc-spark polyline').length,
      actionRows: document.querySelectorAll('#recoverySignalCards [data-context="recovery-metric"]').length,
      bars: document.querySelectorAll('#hybridLoadOverview .rc-load-bar').length,
      tabs: document.querySelectorAll('#analytics-recovery [data-an-tab]').length,
      primaryActions: [...document.querySelectorAll('#analytics-recovery .rc-btn:not(.rc-btn--quiet)')].length,
    }));
    check(structure.range && structure.trend >= 1, `${label}: compact readiness range/trend missing`);
    check(structure.metrics >= 3 && structure.sparks >= 2 && structure.actionRows >= 3, `${label}: metric rows/sparklines/drilldowns missing (${JSON.stringify(structure)})`);
    check(structure.bars === 7, `${label}: 7-day load chart missing`);
    check(structure.tabs === 0, `${label}: internal tabs should be removed`);
    check(structure.primaryActions <= 1, `${label}: more than one prominent action on Recovery (${structure.primaryActions})`);
    // Metric drilldown opens HRV detail with current/usual range/chart/method.
    await page.click('#recoverySignalCards [data-context="recovery-metric"][data-entity="recovery.hrv"]');
    await page.waitForSelector('#analytics-recovery-metric.active');
    await page.waitForSelector('.rm-chart[data-ichart] svg path');
    const detail = await page.evaluate(() => ({
      title: document.querySelector('#recoveryMetricDetail h2')?.textContent?.trim(),
      text: (document.querySelector('#analytics-recovery-metric')?.innerText || '').replace(/\s+/g, ' ').trim(),
      cycles: document.querySelectorAll('[data-recovery-metric-range]').length,
      method: !!document.querySelector('.metric-method'),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      small: [...document.querySelectorAll('#analytics-recovery-metric button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 43.5; }).length,
    }));
    check(detail.title === 'HRV', `${label}: HRV detail title (${detail.title})`);
    check(/Current.*usual range.*Period average/i.test(detail.text), `${label}: detail lacks current/usual/average summary`);
    check(/Updated today|Updated/i.test(detail.text), `${label}: detail lacks last updated copy`);
    check(detail.cycles === 3 && detail.method, `${label}: detail range controls or method disclosure missing`);
    check(!detail.overflow && detail.small === 0, `${label}: detail overflow/small controls`);
    check(!/High evidence|Personal baselines|Practical implications/.test(detail.text), `${label}: detail repeats rejected technical blocks`);
    // Back to Recovery, then open Training load detail.
    await page.click('#view-analytics .subview-back-btn');
    await page.waitForSelector('#analytics-recovery.active');
    await page.click('#hybridLoadOverview [data-context="training-load"]');
    await page.waitForSelector('#analytics-training-load.active');
    const load = await page.evaluate(() => ({
      title: document.querySelector('#trainingLoadDetail h1')?.textContent?.trim(),
      text: (document.querySelector('#trainingLoadDetail')?.innerText || '').replace(/\s+/g, ' ').trim(),
      weekly: document.querySelectorAll('#trainingLoadWeekly .ibar__point').length,
      daily: document.querySelectorAll('#trainingLoadDaily .ibar__point').length,
      compare: document.querySelectorAll('#trainingLoadCompare .tld-compare').length,
      mix: document.querySelectorAll('#trainingLoadMix .tld-mix li').length,
      muscles: document.querySelectorAll('#trainingLoadMuscles .tld-muscles li').length,
      disclosures: document.querySelectorAll('#trainingLoadDetail details.tld-disclosure').length,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      small: [...document.querySelectorAll('#analytics-training-load button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 43.5; }).length,
    }));
    console.log(`Training load ${label}:`, JSON.stringify({ weekly: load.weekly, daily: load.daily, compare: load.compare, mix: load.mix }));
    check(load.title === 'Training load', `${label}: training load title missing`);
    check(load.weekly >= 4 && load.daily === 7, `${label}: weekly/daily charts missing`);
    check(load.compare === 2, `${label}: resistance/cardio comparison missing`);
    check(load.mix >= 3 && load.muscles >= 1, `${label}: duration mix or muscle exposure missing`);
    check(load.disclosures >= 2, `${label}: effort/methodology disclosures missing`);
    check(!/Building your usual week[\s\S]{0,40}Building your usual week/.test(load.text), `${label}: repeated baseline panels`);
    check(!load.overflow && load.small === 0, `${label}: training load overflow/small controls`);
    check(errors.length === 0, `${label}: browser errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // Hub integration + back label, Progress -> Recovery.
  {
    const { context, page, errors } = await openContext('reduced');
    await page.click('.nav-item[data-target="analytics"]');
    await page.waitForSelector('#analytics-hub.active');
    await page.click('#analytics-hub [data-band="readiness"] .pg-band__head--detail');
    await page.waitForSelector('#analytics-recovery.active');
    const backLabel = await page.locator('#view-analytics .subview-back-btn').innerText().catch(() => '');
    check(/Progress/i.test(backLabel || ''), `hub readiness detail opens Recovery with consistent back control (${backLabel})`);
    check(errors.length === 0, 'hub integration errors');
    await context.close();
  }

  // Home brief: normal, reduced and no-wearable.
  for (const scenario of ['normal', 'reduced']) {
    const { context, page, errors } = await openContext(scenario);
    await page.waitForSelector('#homeReadiness .home-recovery-brief');
    const home = await page.evaluate(() => {
      const row = document.querySelector('#homeReadiness .home-recovery-brief');
      return {
        text: row?.innerText.replace(/\s+/g, ' ').trim() || '',
        status: row?.querySelector('.today-card__readiness-status')?.textContent?.trim() || '',
        score: row?.querySelector('.home-recovery-brief__score')?.textContent?.trim() || '',
        observations: row?.querySelector('.home-recovery-brief__observations')?.textContent?.trim() || '',
        sentence: row?.querySelector('.home-recovery-brief__sentence')?.textContent?.trim() || '',
        spark: row?.querySelectorAll('.home-recovery-brief__spark polyline').length || 0,
        height: Math.round(row?.getBoundingClientRect().height || 0),
        hero: document.querySelector('#homeTodayCard .today-card__title')?.textContent?.trim() || '',
        checkinVisible: !!document.querySelector('#homeRecovery #qaCheckin') && document.querySelector('#homeRecovery #qaCheckin').getBoundingClientRect().height > 0,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    });
    console.log(`Home ${scenario}:`, JSON.stringify(home));
    check(home.status === (scenario === 'reduced' ? 'Low' : 'Ready'), `Home ${scenario}: state missing (${home.status})`);
    check(home.score.startsWith(scenario === 'reduced' ? '48' : '83'), `Home ${scenario}: readiness value missing (${home.score})`);
    check(/HRV/.test(home.observations) && /(Sleep|Resting heart rate)/.test(home.observations), `Home ${scenario}: physiological observations missing (${home.observations})`);
    check(home.sentence.length > 10, `Home ${scenario}: practical sentence missing`);
    check(home.spark >= 1 || scenario === 'reduced', `Home ${scenario}: readiness sparkline missing`);
    check(home.height >= 44 && home.height < 190, `Home ${scenario}: compact brief height ${home.height}`);
    check(home.hero.length > 0, `Home ${scenario}: today's workout hero missing`);
    check(home.checkinVisible, `Home ${scenario}: quiet check-in row missing`);
    check(!home.overflow, `Home ${scenario}: overflow`);
    check(errors.length === 0, `Home ${scenario}: errors ${errors.join('|')}`);
    await context.close();
  }
  {
    const { context, page, errors } = await openContext('nowearable');
    await page.waitForTimeout(300);
    const home = await page.evaluate(() => ({
      brief: document.querySelectorAll('#homeReadiness .home-recovery-brief').length,
      checkinVisible: !!document.querySelector('#homeRecovery #qaCheckin') && document.querySelector('#homeRecovery #qaCheckin').getBoundingClientRect().height > 0,
      hero: document.querySelector('#homeTodayCard .today-card__title')?.textContent?.trim() || '',
      text: document.getElementById('homeRecovery')?.innerText.replace(/\s+/g, ' ').trim() || '',
    }));
    check(home.brief === 0, 'Home no-wearable: no empty recovery health widget');
    check(home.checkinVisible && !/Limited signal|\/ 100/.test(home.text), 'Home no-wearable: quiet check-in only');
    check(home.hero.length > 0, 'Home no-wearable: workout hero preserved');
    check(errors.length === 0, 'Home no-wearable errors');
    await context.close();
  }

  // Train preparation integration: reduced opens context, normal keeps it minimal.
  for (const scenario of ['reduced', 'normal']) {
    const { context, page, errors } = await openContext(scenario);
    await page.click('.nav-item[data-target="workout"]');
    await page.waitForSelector('#trainLanding .tl-today-mount');
    const train = await page.evaluate(() => {
      const details = document.querySelector('#trainLanding .tl-prep-details');
      const recovery = document.querySelector('#trainLanding #trainRecoveryContext');
      return {
        open: details?.hasAttribute('open') || false,
        text: recovery?.textContent.replace(/\s+/g, ' ').trim() || '',
        visible: !!recovery && recovery.getBoundingClientRect().height > 0,
        start: [...document.querySelectorAll('#trainLanding button')].map((b) => b.textContent.trim()).find((label) => /^Start workout/i.test(label)) || '',
        slotHidden: document.querySelector('#trainLanding #trainAdjustmentSlot')?.hidden === true,
      };
    });
    console.log(`Train ${scenario}:`, JSON.stringify(train));
    check(train.text.length > 0, `Train ${scenario}: recovery context missing`);
    check(train.open === (scenario === 'reduced'), `Train ${scenario}: details open state (${train.open})`);
    if (scenario === 'reduced') {
      check(/48\s*\/\s*100/.test(train.text) && /Low/.test(train.text) && /Keep today/.test(train.text), 'Train reduced: meaningful recovery context visible in context');
    } else {
      check(/83\s*\/\s*100/.test(train.text) && /train as planned/i.test(train.text), 'Train normal: minimal within-usual-range context');
    }
    check(train.slotHidden, `Train ${scenario}: Milestone F adjustment slot stays empty/hidden`);
    check(/Start workout/i.test(train.start), `Train ${scenario}: fast workout start preserved`);
    check(errors.length === 0, `Train ${scenario} errors`);
    await context.close();
  }

  // Edge states: stale, conflict, empty.
  {
    const { context, page } = await openContext('stale');
    await openAnalytics(page, 'recovery');
    await page.waitForSelector('#recoverySignalCards');
    const text = await page.$eval('#analytics-recovery', (el) => el.innerText.replace(/\s+/g, ' '));
    check(/Last reading 5 days ago|Last reading/i.test(text), 'stale state: stale reading is named');
    check(/Not up to date/i.test(text) && /last recovery readings are from 5 days ago/i.test(text), 'stale state: stale readings are named as out of date, not absent');
    check(!/No recovery readings yet|No wearable or check-in readings yet/i.test(text), 'stale state: does not contradict existing but stale rows');
    check(/Refresh your recovery data/i.test(text), 'stale state: offers a refresh path');
    check(!/today matches your current readiness/i.test(text), 'stale state: no unsupported current readiness trend');
    check(!/2026-12-/.test(text), 'stale state: no raw ISO dates');
    await context.close();
  }
  {
    const { context, page } = await openContext('conflict');
    await openAnalytics(page, 'recovery');
    await page.waitForSelector('#recoverySignalCards');
    const text = await page.$eval('#analytics-recovery', (el) => el.innerText.replace(/\s+/g, ' '));
    check(/Garmin and Health Connect disagree/i.test(text), 'conflict state: provider disagreement named');
    check(!/High evidence confidence|Conflicting sources/.test(text), 'conflict state: technical status pill removed');
    await context.close();
  }
  {
    const { context, page } = await openContext('empty');
    await openAnalytics(page, 'recovery');
    await page.waitForSelector('#recoveryEmptyState');
    const view = await page.evaluate(() => {
      const root = document.querySelector('#analytics-recovery');
      return {
        text: root?.innerText.replace(/\s+/g, ' ').trim() || '',
        panels: root?.querySelectorAll('.rc-empty-panel').length || 0,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    });
    console.log('Recovery empty:', JSON.stringify({ panels: view.panels, text: view.text.slice(0, 130) }));
    check(/No recovery readings yet/i.test(view.text), 'empty state: consolidated onboarding copy missing');
    check(/Building your usual range/i.test(view.text), 'empty state: building baseline named calmly');
    check(view.panels <= 2, `empty state: consolidated panels only (${view.panels})`);
    check(!view.overflow, 'empty state: overflow');
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  failures.forEach((failure) => console.error(`FAIL: ${failure}`));
  process.exit(1);
}
console.log('Recovery, training load and Home/Train integration browser contract passed.');
