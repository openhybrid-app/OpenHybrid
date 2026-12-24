// =============================================================================
// SETTINGS PAGES BROWSER CHECK — Phase 4
//
// The new IA: 13 pushed pages, one search index, live summaries and the
// existing side-effect owners. Covers navigation, search, units conversion,
// module gating, rest tiers, equipment, data and Health Connect.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { settingsCategoryForPage } from '../js/settings/categories.js';
import { APP_BUILD_ID } from '../js/build-info.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const rel = (req.url || '/') === '/' ? 'index.html' : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const state = {
  schemaVersion: 16, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'act_set',
  weekStartedAt: '2026-11-16',
  settings: { sex: 'male',
    name: 'Browser', theme: 'dark', palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true,
    fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym', reducedMotion: 'system',
    equipment: { barbell: true, rack: true, dumbbells: true, cables: true, pullupBar: true },
    bandWeights: { L: 10, M: 20, H: 30 }, equipmentProfiles: [], restPeriods: { warmup: 45, compound: 180, accessory: 120, isolation: 90 },
    notificationsEnabled: true,
  },
  customPrograms: [],
  weeks: { '1': { activationId: 'act_set', programId: 'hybrid_engine', dates: { mon: '2026-11-16' }, lifts: { mon: { Squat: [{ w: '100', r: '5', c: true }] } }, runs: {}, sessionStatus: {}, sessionSummary: {}, runSessions: {}, liftOrder: {}, liftMeta: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {} } },
  bodyWeightLog: [], wellnessLog: [], healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
  programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
  hybridScore: { history: [], xp: 0, lastRecordedDate: null }, loadMetrics: { atl: 0, ctl: 0 },
};

const browser = await chromium.launch({ headless: true, executablePath });
const failures = [];
const ok = (condition, label) => { if (condition) console.log(`  ok · ${label}`); else { failures.push(label); console.error(`FAIL: ${label}`); } };
const contrastRatio = (foreground, background) => {
  const parse = (value) => {
    const match = String(value || '').match(/rgba?\(([^)]+)\)/);
    if (!match) return null;
    const parts = match[1].split(/[,/ ]+/).filter(Boolean).map(Number);
    return parts.length >= 3 ? { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 } : null;
  };
  const fg = parse(foreground);
  const bg = parse(background);
  if (!fg || !bg || bg.a < 0.95) return null;
  const composite = {
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
  };
  const lum = (color) => {
    const channels = [color.r, color.g, color.b].map((value) => {
      const x = value / 255;
      return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const a = lum(composite);
  const b = lum(bg);
  return Number(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2));
};
const backToHome = async (page) => {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (await page.locator('#settingsPageHost .s-home').count()) return;
    const back = page.locator('#settingsPageHost [data-action="back-to-settings"]').first();
    if (!(await back.count())) break;
    await back.click();
    await page.waitForTimeout(220);
  }
  await page.waitForSelector('#settingsPageHost .s-home');
};
const openCategory = async (page, categoryId) => {
  await page.click(`#settingsPageHost [data-action="open-settings-category"][data-context="${categoryId}"]`);
  await page.waitForSelector('#settingsPageHost .s-page');
};
const openPage = async (page, id) => {
  if (!(await page.locator('#settingsPageHost .s-home').count())) await backToHome(page);
  const category = settingsCategoryForPage(id);
  if (!category) throw new Error(`No Settings category for ${id}`);
  if (category.leaves.length === 1 && category.leaves[0] !== 'profile') {
    // Single-leaf categories open directly from the landing.
    await page.click(`#settingsPageHost [data-action="open-settings-page"][data-context="${id}"]`);
  } else {
    await openCategory(page, category.id);
    await page.click(`#settingsPageHost [data-action="open-settings-page"][data-context="${id}"]`);
  }
  await page.waitForSelector('#settingsPageHost .s-page');
  await page.waitForTimeout(120);
};
try {
  const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: 'Australia/Sydney' });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), ['hybrid_engine_v2_state', JSON.stringify(state)]);
  await context.addInitScript(pinClock, Date.parse('2026-11-20T09:00:00+11:00'));
  // Deterministic permission state for the reminders warning.
  await context.addInitScript(() => {
    if (typeof Notification !== 'undefined') {
      let permission = 'default';
      try {
        Object.defineProperty(Notification, 'permission', { configurable: true, get: () => permission });
        Notification.requestPermission = () => { permission = 'granted'; return Promise.resolve('granted'); };
      } catch (_) {}
    }
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeWeekStrip');
  await page.click('#homeSettingsBtn');
  await page.waitForSelector('#settingsOverlay.active');

  const home = await page.evaluate(() => ({
    categories: [...document.querySelectorAll('#settingsPageHost [data-action="open-settings-category"]')].map((el) => el.getAttribute('data-context')),
    labels: [...document.querySelectorAll('#settingsPageHost [data-action="open-settings-category"] .s-row__label')].map((el) => el.textContent.trim()),
    pages: [...document.querySelectorAll('#settingsPageHost [data-action="open-settings-page"]')].map((el) => el.getAttribute('data-context')),
    tabs: document.querySelectorAll('#settingsTabs').length,
    profile: document.querySelectorAll('#settingsPageHost [data-action="open-settings-profile"]').length,
    search: !!document.querySelector('#settingsSearch'),
    dataPanel: !!document.querySelector('#settingsPageHost .s-data-panel'),
    manageData: document.querySelectorAll('#settingsPageHost .s-data-panel [data-action="open-settings-page"]').length,
    aboutSummary: document.querySelector('#settingsPageHost [data-action="open-settings-page"][data-context="about"] .s-row__value')?.textContent?.trim() || '',
    aboutLabel: document.querySelector('#settingsPageHost [data-action="open-settings-page"][data-context="about"] .s-row__label')?.textContent?.trim() || '',
    notificationsLabel: document.querySelector('#settingsPageHost [data-action="open-settings-page"][data-context="training.reminders"] .s-row__label')?.textContent?.trim() || '',
    dataLabel: document.querySelector('#settingsPageHost [data-action="open-settings-page"][data-context="data.backup"] .s-row__label')?.textContent?.trim() || '',
  }));
  ok(home.categories.join('|') === 'training|connected-apps|personalisation',
    `multi-leaf categories stay directory rows in task order (${home.categories.join('|')})`);
  ok(home.labels.join('|') === 'Training|Connected apps|Appearance',
    `category labels (${home.labels.join('|')})`);
  ok(home.pages.slice(0, 3).join('|') === 'training.reminders|data.backup|about'
    && home.pages.at(-1) === 'data.backup' && home.manageData === 1,
    `single-leaf categories open their leaf directly, and the data panel links Data & backup (${home.pages.join('|')})`);
  ok(home.notificationsLabel === 'Reminders' && home.dataLabel === 'Data & backup' && home.aboutLabel === 'About',
    `single-leaf rows keep their destination labels (${home.notificationsLabel} / ${home.dataLabel} / ${home.aboutLabel})`);
  ok(home.tabs === 0, 'no filter tabs remain');
  ok(home.search && home.dataPanel, 'search and the quiet data summary are present');
  ok(home.profile === 1, 'the landing opens Profile from its summary card');

  // About opens directly from the landing and shows the installed version.
  await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="about"]');
  await page.waitForSelector('#settingsPageHost .s-page');
  const versionDisplay = await page.evaluate(() => ({
    title: document.querySelector('#settingsInstalledVersionTitle')?.textContent?.trim() || '',
    buildId: document.querySelector('#settingsInstalledBuildId')?.textContent?.trim() || '',
    detail: document.querySelector('#settingsPageHost .s-version-panel .s-data-panel__detail')?.textContent?.trim() || '',
    pageTitle: document.querySelector('#settingsPageHost .s-page__title')?.textContent?.trim() || '',
  }));
  ok(versionDisplay.pageTitle === 'About', `About opens in one tap from the landing (${versionDisplay.pageTitle})`);
  ok(/^openHybrid v\d+\.\d+\.\d+(-rc\.[1-9]\d*)?$/.test(versionDisplay.title),
    `About prominently shows the installed semantic version (${versionDisplay.title})`);
  ok(/^b[0-9a-f]{12}$/.test(versionDisplay.buildId) && versionDisplay.buildId === APP_BUILD_ID,
    `About shows the running internal build identifier (${versionDisplay.buildId})`);
  ok(home.aboutSummary === versionDisplay.title,
    `About landing summary agrees with the installed version (${home.aboutSummary})`);
  ok(/running on this device/i.test(versionDisplay.detail), 'version copy identifies the running build');
  await page.evaluate(() => { location.hash = '#/settings/app-support'; });
  await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="about"]');
  ok(await page.locator('#settingsPageHost .s-page__title').textContent() === 'About',
    'the compatibility About category route still renders');
  await backToHome(page);

  // Profile summary card opens the dedicated editor; the legacy category route
  // still renders a single profile entry for deep links.
  await page.click('#settingsPageHost [data-action="open-settings-profile"]');
  await page.waitForSelector('#settingsProfilePanel.active');
  ok(await page.evaluate(() => location.hash === '#/settings/profile'), 'Profile summary card opens the editor');
  ok(await page.locator('#settingsProfilePanel .s-profile-editor').count() === 1, 'Profile editor renders');
  await page.click('#settingsProfilePanel [data-action="back-to-settings"]');
  await page.waitForSelector('#settingsPageHost .s-home');
  await page.evaluate(() => { location.hash = '#/settings/athlete'; });
  await page.waitForSelector('#settingsPageHost .s-page');
  ok(await page.locator('#settingsPageHost .s-page__title').textContent() === 'Profile', 'Profile category renders for deep links');
  ok(await page.locator('#settingsPageHost [data-action="open-settings-profile"]').count() === 1,
    'Profile category has exactly one profile entry');
  ok(await page.locator('#settingsPageHost [data-action="open-settings-page"]').count() === 0,
    'Profile category has no duplicate leaf rows');
  await backToHome(page);

  // Category → leaf → Back restores the exact leaf row focus, then Back again
  // restores the category row focus on the landing.
  await openCategory(page, 'training');
  await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="training.workout"]');
  await page.waitForSelector('#settingsPageHost .s-page');
  ok(await page.locator('#settingsPageHost .s-back').getAttribute('aria-label') === 'Back to Training',
    'leaf Back names the Training category');
  await page.click('#settingsPageHost .s-back');
  await page.waitForFunction(() => location.hash === '#/settings/training');
  await page.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="training.workout"]');
  await page.waitForTimeout(120);
  ok(await page.locator('#settingsPageHost [data-action="open-settings-page"][data-context="training.workout"]').evaluate(
    (row) => document.activeElement === row), 'leaf Back restores focus to the exact category leaf row');
  await page.click('#settingsPageHost .s-back');
  await page.waitForSelector('#settingsPageHost .s-home');
  await page.waitForTimeout(120);
  ok(await page.locator('#settingsPageHost [data-action="open-settings-category"][data-context="training"]').evaluate(
    (row) => document.activeElement === row), 'category Back restores focus to the exact directory row');

  // Search finds the Data & backup leaf and no longer false-matches Equipment.
  await page.fill('#settingsSearch', 'backup');
  const backupResults = await page.evaluate(() => [...document.querySelectorAll('#settingsPageHost [data-action="open-settings-result"]')].map((el) => el.getAttribute('data-context')));
  ok(backupResults.includes('data.backup') && !backupResults.includes('once.equipment'),
    `search backup finds Data & backup, not Equipment (${backupResults.join('|')})`);
  await page.click('#settingsPageHost [data-action="open-settings-result"][data-context="data.backup"]');
  await page.waitForFunction(() => location.hash === '#/settings/data');
  await page.waitForSelector('#settingsPageHost .s-page');
  ok(await page.locator('#settingsPageHost .s-page__title').textContent() === 'Data & backup', 'search result opens the exact leaf');
  await page.click('#settingsPageHost .s-back');
  await page.waitForFunction(() => location.hash === '#/settings');
  await page.waitForTimeout(140);
  ok(await page.locator('#settingsSearch').inputValue() === 'backup', 'Back restores the leaf search query');
  ok(await page.locator('#settingsPageHost [data-action="open-settings-result"][data-context="data.backup"]').evaluate(
    (row) => document.activeElement === row), 'Back restores focus to the leaf search result');
  await page.fill('#settingsSearch', '');
  await page.waitForSelector('#settingsPageHost [data-action="open-settings-category"]');

  // The landing data summary opens the existing Data & backup leaf.
  await page.click('#settingsPageHost .s-data-panel [data-action="open-settings-page"][data-context="data.backup"]');
  await page.waitForFunction(() => location.hash === '#/settings/data');
  await page.waitForSelector('#settingsPageHost .s-page');
  ok(await page.locator('#settingsPageHost .s-page__title').textContent() === 'Data & backup',
    'Manage data opens Data & backup');
  ok(await page.locator('#settingsPageHost .s-back').getAttribute('aria-label') === 'Back to Settings',
    'deep leaf opened from the landing names Settings');
  await backToHome(page);

  // Appearance: text size scales the ROOT (one CSS hook), not one component.
  await openPage(page, 'once.look');
  await page.click('[data-setting-segment="textSize"][data-value="xlarge"]');
  await page.waitForFunction(() => document.documentElement.dataset.textSize === 'xlarge');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.textSize === 'xlarge', null, { timeout: 3000 }).catch(() => {});
  const large = await page.evaluate(() => ({
    attr: document.documentElement.dataset.textSize,
    font: parseFloat(getComputedStyle(document.documentElement).fontSize),
    stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.textSize,
  }));
  ok(large.attr === 'xlarge' && large.stored === 'xlarge', 'text size persists');
  ok(large.font > 18, `Extra large grows the root font (${large.font}px)`);
  await page.click('[data-setting-segment="textSize"][data-value="default"]');
  await page.waitForFunction(() => document.documentElement.dataset.textSize === 'default');
  ok(true, 'text size returns to Default');
  await backToHome(page);
  await page.waitForSelector('#settingsPageHost [data-action="open-settings-category"][data-context="personalisation"]');


  // Search finds a setting, opens its page and pulses the exact row.
  await page.fill('#settingsSearch', 'theme');
  const results = await page.locator('[data-action="open-settings-result"]').count();
  ok(results >= 1, 'search returns settings results');
  await page.fill('#settingsSearch', 'thm');
  ok(await page.locator('[data-action="open-settings-result"][data-context="theme"]').count() === 1, 'search is fuzzy across labels');
  await page.fill('#settingsSearch', 'theme');
  await page.click('[data-action="open-settings-result"][data-context="theme"]');
  await page.waitForFunction(() => location.hash.startsWith('#/settings/look-home'));
  ok(await page.locator('#settingsPageHost [data-setting-key="theme"]').count() >= 1, 'search result opens Look & Home on Theme');
  await page.click('#settingsPageHost .s-back');
  await page.waitForFunction(() => location.hash === '#/settings');
  ok(await page.locator('#settingsSearch').inputValue() === 'theme', 'Back restores the Settings query');
  ok(await page.locator('[data-action="open-settings-result"][data-context="theme"]').evaluate(
    (row) => document.activeElement === row), 'Back restores focus to the exact Settings result');
  await page.fill('#settingsSearch', '');
  await page.waitForSelector('#settingsPageHost [data-action="open-settings-category"][data-context="personalisation"]');

  // ST6: the unit switch is DISPLAY-ONLY — no confirm, no rewrite. Storage stays
  // canonical kilograms; the athlete just reads pounds from now on.
  await openPage(page, 'once.units');
  const unitLabels = await page.evaluate(() => Object.fromEntries(['weightUnit', 'distanceUnit', 'measurementUnit'].map((key) => [
    key,
    [...document.querySelectorAll(`#settingsPageHost [data-setting-segment="${key}"]`)].map((button) => button.textContent.trim()),
  ])));
  ok(JSON.stringify(unitLabels.weightUnit) === JSON.stringify(['kg', 'lbs'])
    && JSON.stringify(unitLabels.distanceUnit) === JSON.stringify(['km', 'mi'])
    && JSON.stringify(unitLabels.measurementUnit) === JSON.stringify(['cm', 'in']),
  `Units labels use canonical lowercase symbols (${JSON.stringify(unitLabels)})`);
  await page.click('[data-setting-segment="weightUnit"][data-value="lbs"]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.weightUnit === 'lbs');
  const switched = await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
    return {
      unit: saved.settings?.weightUnit,
      weight: saved.weeks?.['1']?.lifts?.mon?.Squat?.[0]?.w,
      unitBasis: saved.unitBasis,
      toast: document.getElementById('sysToast')?.textContent?.trim() || '',
    };
  });
  ok(switched.unit === 'lbs' && Number(switched.weight) === 100,
    `the stored 100 kg set is NOT rewritten (${switched.weight})`);
  ok(!(await page.locator('.cmodal__btn--ok').count()), 'the unit switch asks for no confirmation');
  ok(/stored data unchanged/i.test(switched.toast), `the toast says nothing was rewritten (${switched.toast})`);

  // Threshold pace rejects a typo and stores a valid mm:ss.
  await page.fill('#settingsThresholdPace', '4.30');
  await page.locator('#settingsThresholdPace').press('Tab');
  ok((await page.textContent('#sysToast')) === 'Enter pace as mm:ss', 'invalid threshold pace is refused');
  await page.fill('#settingsThresholdPace', '4:30');
  await page.locator('#settingsThresholdPace').press('Tab');
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.thresholdPaceSeconds) === 270, '4:30 stores 270 s');

  const readPaceField = () => page.evaluate(() => ({
    value: document.getElementById('settingsThresholdPace')?.value || '',
    unit: document.getElementById('settingsThresholdPaceUnit')?.textContent?.trim() || '',
    aria: document.getElementById('settingsThresholdPace')?.getAttribute('aria-label') || '',
    stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.thresholdPaceSeconds,
  }));
  const switchDistance = async (unit) => {
    await page.click(`[data-setting-segment="distanceUnit"][data-value="${unit}"]`);
    await page.waitForFunction((next) => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.distanceUnit === next, unit);
    await page.waitForTimeout(200);
  };
  const kmField = await readPaceField();
  ok(kmField.value === '4:30' && kmField.unit === '/km', `km pace shows 4:30 /km (${kmField.value} ${kmField.unit})`);
  await switchDistance('mi');
  const miField = await readPaceField();
  ok(miField.value === '7:15' && miField.unit === '/mi', `mi pace shows 7:15 /mi (${miField.value} ${miField.unit})`);
  ok(/minutes per mi/.test(miField.aria), `pace aria names the unit (${miField.aria})`);
  ok(miField.stored === 270, `unit switch does not rewrite canonical seconds (${miField.stored})`);
  for (let index = 0; index < 3; index += 1) {
    await switchDistance('km');
    await switchDistance('mi');
  }
  const stable = await readPaceField();
  ok(stable.value === '7:15' && stable.stored === 270, `repeated unit switches do not drift (${stable.value}, ${stable.stored})`);
  await page.fill('#settingsThresholdPace', '8:03');
  await page.locator('#settingsThresholdPace').press('Tab');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.thresholdPaceSeconds === 300);
  await switchDistance('km');
  const converted = await readPaceField();
  ok(converted.value === '5:00' && converted.unit === '/km' && converted.stored === 300,
    `8:03 /mi stores 300 s/km and renders 5:00 /km (${converted.value} ${converted.stored})`);
  await switchDistance('mi');
  await page.fill('#settingsThresholdPace', '4.30');
  await page.locator('#settingsThresholdPace').press('Tab');
  ok((await page.textContent('#sysToast')) === 'Enter pace as mm:ss', 'invalid mi pace is refused');
  const invalid = await readPaceField();
  ok(invalid.stored === 300, `invalid mi pace leaves canonical storage untouched (${invalid.stored})`);

  await backToHome(page);

  // Rest tiers: presets and a custom value still reach the existing owner.
  await openPage(page, 'training.timers');
  const presetState = () => page.evaluate(() => [...document.querySelectorAll('[data-action="rest-preset"]')].map((button) => ({
    name: button.getAttribute('data-preset'),
    selected: button.classList.contains('is-selected'),
    pressed: button.getAttribute('aria-pressed'),
  })));
  const initialPreset = await presetState();
  ok(initialPreset.find((preset) => preset.name === 'hypertrophy')?.selected === true
    && initialPreset.find((preset) => preset.name === 'hypertrophy')?.pressed === 'true',
    `Standard is selected initially (${JSON.stringify(initialPreset)})`);
  ok(initialPreset.filter((preset) => preset.selected).length === 1, 'only one preset is selected initially');
  await page.click('[data-action="rest-preset"][data-preset="efficient"]');
  ok((await page.inputValue('#settingsRestCompound')) === '2:00', 'rest preset updates the compound tier');
  const efficient = await presetState();
  ok(efficient.find((preset) => preset.name === 'efficient')?.selected === true
    && efficient.find((preset) => preset.name === 'efficient')?.pressed === 'true'
    && efficient.filter((preset) => preset.selected).length === 1,
    `Efficient is the only selected preset (${JSON.stringify(efficient)})`);
  await page.fill('#settingsRestCompound', '2:15');
  await page.locator('#settingsRestCompound').press('Tab');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.restPeriods?.compound === 135);
  const custom = await presetState();
  ok(custom.every((preset) => !preset.selected && preset.pressed === 'false'),
    `custom rest leaves all presets unselected (${JSON.stringify(custom)})`);
  const restError = page.locator('#settingsRestCompound').locator('xpath=../span[contains(@class,"s-number__error")]');
  await page.fill('#settingsRestCompound', '2:75');
  await page.locator('#settingsRestCompound').press('Enter');
  await page.waitForTimeout(100);
  ok(/Seconds must be 00–59/.test(await restError.textContent() || '')
    && await restError.isVisible()
    && await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.restPeriods?.compound) === 135,
  'rest duration rejects out-of-range seconds inline without writing');
  await page.locator('#settingsRestCompound').press('Escape');
  ok((await page.inputValue('#settingsRestCompound')) === '2:15' && !(await restError.isVisible()),
    'Escape restores the last committed rest duration');
  await page.fill('#settingsRestCompound', '2:30');
  await page.locator('#settingsRestCompound').press('Enter');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.restPeriods?.compound === 150);
  ok(await page.evaluate(() => document.activeElement?.getAttribute?.('data-setting-duration') === 'restPeriods.compound'),
    'committing a rest duration keeps focus on that tier');

  // Reset and reload both re-establish the exact preset state.
  await page.click('[data-action="reset-settings-page"][data-page="training.timers"]');
  await page.waitForSelector('[data-cm="ok"]');
  await page.click('[data-cm="ok"]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.restPeriods?.compound === 180);
  const reset = await presetState();
  ok(reset.find((preset) => preset.name === 'hypertrophy')?.selected === true
    && reset.filter((preset) => preset.selected).length === 1,
    'reset restores the Standard selected state');
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.click('#homeSettingsBtn');
  await page.waitForSelector('#settingsOverlay.active');
  await openPage(page, 'training.timers');
  const reloaded = await presetState();
  ok(reloaded.find((preset) => preset.name === 'hypertrophy')?.selected === true
    && reloaded.find((preset) => preset.name === 'hypertrophy')?.pressed === 'true',
    'reload keeps the Standard selected state');

  // Module gating hides the related row and the notification.
  await backToHome(page);
  await openPage(page, 'once.modules');
  await page.locator('label.s-switch', { has: page.locator('input[data-setting-key="modules.fasting"]') }).click();
  await page.waitForFunction(() => document.documentElement.dataset.moduleFasting === 'off');
  await backToHome(page);
  await openPage(page, 'training.reminders');
  ok(await page.locator('input[data-setting-key="notifFastingStage"]').count() === 0, 'fasting nudge hides with its module');
  const notif = await page.evaluate(() => ({
    permission: !!document.getElementById('settingsNotifPermission'),
    allow: !!document.querySelector('#settingsNotifPermission [data-action="request-notifications"]'),
    text: document.getElementById('settingsNotifPermission')?.textContent?.replace(/\s+/g, ' ').trim() || '',
  }));
  ok(notif.permission, 'the reminders page warns about permission');
  ok(notif.allow, 'the permission warning offers an Allow action');
  ok(/permission|notification/i.test(notif.text), `the permission warning explains itself (${notif.text})`);
  // Toggling the master switch asks for permission and refreshes the prompt.
  const notifToggle = page.locator('label.s-switch', { has: page.locator('input[data-setting-key="notificationsEnabled"]') });
  await notifToggle.click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.notificationsEnabled === false);
  ok(await page.locator('#settingsNotifPermission').count() === 0, 'turning reminders off removes the permission prompt');
  await notifToggle.click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.notificationsEnabled === true);
  await page.waitForFunction(() => /Reminders active/.test(document.getElementById('settingsNotifStatus')?.textContent || ''));
  ok(await page.locator('#settingsNotifPermission').count() === 0,
    'turning reminders on requests permission and clears the prompt once granted');
  ok(/Reminders active/.test(await page.textContent('#settingsNotifStatus') || ''),
    'granted permission shows one active reminder status');
  // Reminder time accepts native keyboard edits, refuses empty time and reverts on Escape.
  await page.fill('#settingsReminderTime', '06:45');
  await page.locator('#settingsReminderTime').dispatchEvent('change');
  await page.waitForFunction(() => {
    const rt = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.reminderTime;
    return rt?.hour === 6 && rt?.minute === 45;
  });
  const timeError = page.locator('#settingsReminderTime').locator('xpath=../span[contains(@class,"s-number__error")]');
  await page.evaluate(() => {
    const input = document.getElementById('settingsReminderTime');
    input.value = '';
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(80);
  ok(/Choose a time/.test(await timeError.textContent() || '') && await timeError.isVisible(),
    'an empty reminder time shows an inline error');
  await page.locator('#settingsReminderTime').press('Escape');
  ok((await page.inputValue('#settingsReminderTime')) === '06:45' && !(await timeError.isVisible()),
    'Escape restores the committed reminder time');
  await backToHome(page);
  await openPage(page, 'once.modules');
  await page.locator('label.s-switch', { has: page.locator('input[data-setting-key="modules.fasting"]') }).click();
  await page.waitForFunction(() => document.documentElement.dataset.moduleFasting === 'on');

  // Disabled module: Integrations is absent from its category and from search;
  // the module switch itself stays findable.
  await page.locator('label.s-switch', { has: page.locator('input[data-setting-key="modules.health"]') }).click();
  await page.waitForFunction(() => document.documentElement.dataset.moduleHealth === 'off');
  await backToHome(page);
  await page.fill('#settingsSearch', 'health connect');
  const healthResults = await page.evaluate(() => [...document.querySelectorAll('#settingsPageHost [data-action="open-settings-result"]')].map((el) => el.getAttribute('data-context')));
  ok(!healthResults.includes('connections.integrations')
    && !healthResults.includes('healthConnect.stepGoal')
    && !healthResults.includes('healthConnect.syncFields'),
    `health off: search omits unavailable integration results (${healthResults.join('|')})`);
  ok(healthResults.includes('modules.health'), 'health off: the Modules switch stays searchable');
  await page.fill('#settingsSearch', '');
  await openCategory(page, 'connected-apps');
  ok(await page.locator('#settingsPageHost [data-action="open-settings-page"][data-context="connections.integrations"]').count() === 0,
    'health off: Connected apps omits the gated leaf');
  await backToHome(page);
  await openPage(page, 'once.modules');
  await page.locator('label.s-switch', { has: page.locator('input[data-setting-key="modules.health"]') }).click();
  await page.waitForFunction(() => document.documentElement.dataset.moduleHealth === 'on');

  // Equipment page renders the profile, kit, plates and bands controls.
  await backToHome(page);
  await openPage(page, 'once.equipment');
  const equipment = await page.evaluate(() => ({
    profile: !!document.querySelector('#settingsEquipmentProfile'),
    plates: !!document.querySelector('#settingsPlates'),
    bands: !!document.querySelector('#settingsBandLight'),
    grid: !!document.querySelector('#settingsPageHost .s-equipment-grid'),
    kit: document.querySelectorAll('[data-equipment]').length,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }));
  ok(equipment.profile && equipment.plates && equipment.bands, 'equipment profile, plates and bands render');
  ok(equipment.kit >= 9, 'all equipment switches render');
  ok(equipment.grid, 'equipment kit renders as a compact selectable grid');
  ok(!equipment.overflow, 'equipment page does not overflow');
  const bandInput = page.locator('#settingsBandLight');
  const bandError = bandInput.locator('xpath=../span[contains(@class,"s-number__error")]');
  const bandBefore = await bandInput.inputValue();
  await bandInput.fill('abc');
  await bandInput.press('Enter');
  await page.waitForTimeout(100);
  ok(await bandError.isVisible() && (await bandError.textContent() || '').length > 0,
    'invalid band weight shows an inline error');
  await bandInput.press('Escape');
  ok((await bandInput.inputValue()) === bandBefore && !(await bandError.isVisible()),
    'Escape restores the committed band weight');
  await bandInput.fill('12.5');
  await bandInput.press('Enter');
  await page.waitForFunction(() => {
    const saved = JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}');
    const active = saved?.settings?.bandWeights;
    return active && Math.abs(Number(active.L) - 12.5) < 0.01;
  });
  ok(true, 'a valid band weight commits in canonical kilograms');

  // Data & backup exposes every export/import action, storage and danger.
  await backToHome(page);
  await openPage(page, 'data.backup');
  const dataActions = await page.evaluate(() => [...document.querySelectorAll('#settingsPageHost [data-action]')].map((el) => el.getAttribute('data-action')));
  const autoBackupSupported = await page.evaluate(() => !!window.HybridAutoBackupBridge);
  const expectedActions = ['export-data', 'export-training-context', 'export-csv', 'import-data', 'import-external-csv', 'reset-all-data'];
  if (autoBackupSupported) expectedActions.push('auto-backup-folder');
  for (const action of expectedActions) {
    ok(dataActions.includes(action), `Data & backup has ${action}`);
  }
  if (!autoBackupSupported) {
    ok(!dataActions.includes('auto-backup-folder'), 'a browser omits the Android-only automatic-backup folder action');
  }
  ok(await page.locator('#settingsPageHost #settingsImportFile').count() === 1, 'the import file input exists');
  ok(!dataActions.includes('import-fit-files'), 'Data & privacy no longer duplicates the Connected apps FIT import');
  const backupButtons = await page.evaluate(() => ({
    download: getComputedStyle(document.getElementById('settingsDownloadBackupBtn')).display,
    restore: getComputedStyle(document.getElementById('settingsRestoreBackupBtn')).display,
  }));
  ok(backupButtons.download === 'none' && backupButtons.restore === 'none',
    `previous-import backup actions are hidden until a copy exists (${JSON.stringify(backupButtons)})`);

  // Connected services links to the dedicated Health Connect detail page.
  await backToHome(page);
  await openPage(page, 'connections.integrations');
  ok(await page.locator('#settingsPageHost [data-action="import-fit-files"]').count() === 1, 'Connected apps keeps FIT import reachable');
  ok(await page.locator('#settingsPageHost [data-action="open-settings-page"][data-context="connections.health-connect"]').count() === 1, 'Connected services links to Health Connect detail');
  await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="connections.health-connect"]');
  await page.waitForSelector('#settingsPageHost [data-hc-field]');
  await page.waitForTimeout(220);
  ok(await page.locator('#settingsStepGoal').count() === 1, 'Health Connect step goal renders');
  ok((await page.inputValue('#settingsStepGoal')) === '10,000', 'the step goal is grouped (10,000)');
  ok(await page.locator('[data-hc-field="steps"]').count() === 1, 'Health Connect sync fields render');
  const hc = await page.evaluate(() => ({
    disabled: [...document.querySelectorAll('[data-hc-field]')].every((el) => el.disabled),
    rows: [...document.querySelectorAll('[data-hc-field]')].map((el) => el.closest('.s-row')?.getAttribute('aria-disabled')),
    reason: document.body.textContent.includes('Connect Health Connect first.'),
    strava: /\bStrava\b/.test(document.body.textContent),
  }));
  ok(hc.disabled && hc.rows.every((v) => v === 'true'), 'Health Connect data toggles are disabled until connected');
  ok(hc.reason, 'the disabled toggles name their reason');
  ok(!hc.strava, 'the dead Strava row is gone');
  const stepGoalText = await page.inputValue('#settingsStepGoal');
  ok(stepGoalText === '10,000', `the step goal is grouped (${stepGoalText})`);
  await page.fill('#settingsStepGoal', '12,500');
  await page.press('#settingsStepGoal', 'Tab');
  await page.waitForTimeout(120);
  const storedGoal = await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').healthConnect?.stepGoal);
  ok(storedGoal === 12500, `a grouped step goal saves the plain number (${storedGoal})`);
  await page.fill('#settingsStepGoal', '10');
  await page.press('#settingsStepGoal', 'Tab');
  await page.waitForTimeout(120);
  const keptGoal = await page.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}').healthConnect?.stepGoal);
  const invalidGoal = await page.inputValue('#settingsStepGoal');
  const stepGoalError = await page.locator('#settingsStepGoal').locator('xpath=../span[contains(@class,"s-number__error")]').textContent();
  ok(keptGoal === 12500 && invalidGoal === '10' && /between/i.test(stepGoalError),
    `an implausible step goal is refused with an inline error and never saved (${keptGoal}/${invalidGoal}/${stepGoalError})`);

  // Search no-results is announced, and closing/reopening clears it.
  await backToHome(page);
  await page.fill('#settingsSearch', 'zzzz-no-setting');
  const empty = await page.locator('#settingsPageHost .s-empty').textContent();
  ok(/No settings match/.test(empty || ''), 'no-results state is shown');
  await page.click('#settingsOverlay [data-action="close-settings"]');
  await page.waitForFunction(
    () => !document.getElementById('settingsOverlay')?.classList.contains('active'),
    null,
    { timeout: 5000 },
  );
  await page.click('#homeSettingsBtn');
  await page.waitForSelector('#settingsOverlay.active');
  ok((await page.inputValue('#settingsSearch')) === '', 'reopening Settings clears search');

  // Profile search result opens the Profile panel at the exact anchor row.
  await page.fill('#settingsSearch', 'name');
  await page.click('#settingsPageHost [data-action="open-settings-result"][data-context="name"]');
  await page.waitForSelector('#settingsProfilePanel.active');
  await page.waitForFunction(() => location.hash === '#/settings/profile/name');
  await page.waitForTimeout(260);
  const profileAnchor = await page.evaluate(() => {
    const row = document.querySelector('#settingsProfilePanel [data-setting-key="name"]');
    const scroller = document.querySelector('#settingsProfilePanel .settings-body');
    const rect = row?.getBoundingClientRect();
    const hostRect = scroller?.getBoundingClientRect();
    return {
      found: !!row,
      pulsed: !!row?.classList.contains('is-pulse'),
      visible: !!rect && !!hostRect && rect.bottom > hostRect.top && rect.top < hostRect.bottom,
    };
  });
  ok(profileAnchor.found, 'Profile search result resolves to the visible Name row');
  ok(profileAnchor.pulsed, 'Profile search result pulses the anchored row');
  ok(profileAnchor.visible, 'Profile search result scrolls the anchored row into view');
  await page.click('#settingsProfilePanel [data-action="back-to-settings"]');
  await page.waitForFunction(() => location.hash === '#/settings');
  await page.waitForTimeout(160);
  ok(await page.locator('#settingsSearch').inputValue() === 'name', 'Returning from Profile restores the Settings query');
  await page.fill('#settingsSearch', '');
  await page.waitForSelector('#settingsPageHost [data-action="open-settings-category"]');

  // Licences: the shipped notices render in-app, not behind a GitHub link.
  await openPage(page, 'about');
  await page.click('[data-action="open-licenses"]');
  await page.waitForSelector('#licensesSheet.active');
  await page.waitForSelector('#licensesBody pre', { timeout: 4000 });
  const licences = await page.evaluate(() => ({
    text: document.getElementById('licensesBody')?.textContent || '',
    focused: document.activeElement?.className || '',
    dialogs: document.querySelectorAll('[role="dialog"][aria-modal="true"]').length,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }));
  ok(/Body Muscles/.test(licences.text), 'Licences shows the Body Muscles notice');
  ok(/This product includes software developed by Ivan Vulović/.test(licences.text), 'the upstream NOTICE is reproduced');
  ok(/Apache License/.test(licences.text), 'the Apache licence text is present');
  ok(licences.focused.includes('sheet-close-btn'), 'focus lands on the Licences close button');
  ok(licences.dialogs === 1, 'exactly one modal dialog is exposed');
  ok(!licences.overflow, 'the Licences sheet does not overflow');
  await page.click('#licensesSheet [data-action="close-licenses"]');
  await page.waitForTimeout(150);
  ok(await page.evaluate(() => !document.querySelector('#licensesSheet.active')), 'Licences closes');
  ok(await page.evaluate(() => document.activeElement?.getAttribute('data-action')) === 'open-licenses',
    'focus returns to the Licences row');
  await backToHome(page);

  ok(errors.length === 0, `no page errors (${errors.join('; ') || 'none'})`);
  await context.close();

  // Direct read-only rows navigate out of Settings; provider pages are honest
  // without native bridges; History opens above the closed Settings overlay.
  {
    const navState = {
      ...state,
      settings: {
        sex: 'male', ...state.settings,
        modules: { running: true, fasting: true, health: true, recovery: true },
        equipmentProfiles: [], equipmentTier: 'gym',
      },
      healthConnect: { connected: false, syncFields: { steps: true, restingHR: true, hrv: true, sleep: true } },
    };
    const ctx = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: 'Australia/Sydney', colorScheme: 'dark' });
    await ctx.addInitScript(([key, value]) => localStorage.setItem(key, value), ['hybrid_engine_v2_state', JSON.stringify(navState)]);
    await ctx.addInitScript(pinClock, Date.parse('2026-11-20T09:00:00+11:00'));
    const p = await ctx.newPage();
    const navErrors = [];
    p.on('pageerror', (error) => navErrors.push(String(error)));
    const openSettings = async () => {
      await p.goto(base, { waitUntil: 'load' });
      // Wait for Home hydration and the real Settings gear, not just static
      // scaffolding: a slow runner can otherwise click before modules boot.
      await p.waitForSelector('#view-home.active .today-card', { timeout: 60000 });
      await p.waitForSelector('#homeSettingsBtn', { state: 'visible', timeout: 30000 });
      await p.click('#homeSettingsBtn');
      await p.waitForSelector('#settingsOverlay.active', { timeout: 30000 });
    };

    await openSettings();
    await openPage(p, 'training.workout');
    await p.click('#settingsPageHost [data-setting-key="exercisePrefs"]');
    await p.waitForSelector('#trainLibraryScreen:not([hidden])');
    await p.waitForFunction(() => !document.getElementById('settingsOverlay')?.classList.contains('active'));
    ok(true, 'Exercise options closes Settings and opens the Exercise Library');

    await openSettings();
    await openPage(p, 'training.schedule');
    await p.click('#settingsPageHost [data-setting-key="musclePriorities"]');
    await p.waitForSelector('#volumeGuideHeading');
    await p.waitForFunction(() => !document.getElementById('settingsOverlay')?.classList.contains('active'));
    ok(true, 'Muscle priorities closes Settings and opens the Volume Guide');

    await openSettings();
    await openPage(p, 'connections.integrations');
    await p.click('#settingsPageHost [data-action="open-settings-page"][data-context="connections.garmin"]');
    await p.waitForSelector('#settingsPageHost .s-page[aria-label="Garmin Connect"]');
    ok(/Android app only/.test(await p.textContent('#settingsPageHost') || '')
      && await p.locator('#settingsPageHost [data-action="garmin-sync-now"]').count() === 0
      && await p.locator('#settingsPageHost #garminApiKeyInput').count() === 0,
    'Garmin detail explains browser availability without dead controls');
    await p.click('#settingsPageHost .s-back');
    await p.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="connections.health-connect"]');
    await p.click('#settingsPageHost [data-action="open-settings-page"][data-context="connections.health-connect"]');
    await p.waitForSelector('#settingsPageHost .s-page[aria-label="Health Connect"]');
    ok(/openHybrid Android app/.test(await p.textContent('#settingsPageHost') || '')
      && await p.locator('#settingsPageHost #hcConnectBtn').count() === 0,
    'Health Connect detail explains browser availability without a dead Connect button');
    await p.click('#settingsPageHost .s-back');
    await p.waitForSelector('#settingsPageHost [data-action="open-activities"]');
    await p.click('#settingsPageHost [data-action="open-activities"]');
    await p.waitForSelector('#activitiesScreen', { state: 'visible' });
    await p.waitForFunction(() => !document.getElementById('settingsOverlay')?.classList.contains('active'));
    ok(true, 'Imported activities closes Settings before opening History');
    ok(navErrors.length === 0, `navigation/provider states have no page errors (${navErrors.join('; ') || 'none'})`);
    await ctx.close();
  }

  // An optional numeric profile value that has never been set is blank, not a
  // fabricated 0 cm, and direct keyboard entry commits a real height.
  {
    const ctx = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: 'Australia/Sydney' });
    await ctx.addInitScript(([key, value]) => localStorage.setItem(key, value), ['hybrid_engine_v2_state', JSON.stringify({ ...state, settings: { sex: 'male', ...state.settings } })]);
    await ctx.addInitScript(pinClock, Date.parse('2026-11-20T09:00:00+11:00'));
    const p = await ctx.newPage();
    await p.goto(`${base}/#/settings/profile`, { waitUntil: 'networkidle' });
    await p.waitForSelector('#settingsProfilePanel.active', { timeout: 10000 });
    const heightInput = '#settingsProfilePanel [data-setting-number="heightCm"]';
    const heightBefore = await p.evaluate((sel) => {
      const input = document.querySelector(sel);
      return {
        value: input?.value ?? null,
        placeholder: input?.getAttribute('placeholder') || '',
        stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.heightCm ?? null,
      };
    }, heightInput);
    ok(heightBefore.value === '' && /e\.g\. 175/.test(heightBefore.placeholder) && heightBefore.stored == null,
      `Profile leaves an unset height blank with a placeholder, not 0 cm (${JSON.stringify(heightBefore)})`);
    await p.fill(heightInput, '175');
    await p.press(heightInput, 'Enter');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.heightCm === 175);
    const heightAfter = await p.evaluate((sel) => ({
      value: document.querySelector(sel)?.value ?? '',
      stored: JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.heightCm ?? null,
    }), heightInput);
    ok(heightAfter.value === '175' && heightAfter.stored === 175,
      `Height commits from direct keyboard entry and persists in cm (${JSON.stringify(heightAfter)})`);
    await ctx.close();
  }

  // Settings 4.0 direct numeric entry, imperial conversion, inline errors,
  // cancel/persistence and the focused Progression page.
  {
    const seedState = {
      ...state,
      settings: {
        sex: 'male', name: 'Numeric Athlete', theme: 'dark', palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km',
        measurementUnit: 'cm', onboardingComplete: true, weekStartDay: 'mon', equipmentProfiles: [],
        restPeriods: { warmup: 45, compound: 180, accessory: 120, isolation: 90 },
        restTimerEnabled: true, restAlertSound: true, restAlertVolume: 0.4,
        progressionIncrement: 2.5, progressionStrategy: 'double', progressionGoal: 'strength',
        recoveryAwareProgression: true, heightCm: null, defaultBodyWeight: null, targetWeight: null,
        birthDate: '', notificationsEnabled: false,
        ...state.settings,
      },
      bodyWeightLog: [{ date: '2026-11-02', weight: 80 }],
      bodyMeasurements: [],
    };
    // Explicitly clear options that the shared fixture does not need to inherit.
    seedState.settings.heightCm = null;
    seedState.settings.defaultBodyWeight = null;
    seedState.settings.targetWeight = null;
    seedState.settings.birthDate = '';
    const ctx = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: 'Australia/Sydney', colorScheme: 'dark' });
    await ctx.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, ['hybrid_engine_v2_state', JSON.stringify(seedState)]);
    await ctx.addInitScript(pinClock, Date.parse('2026-11-20T09:00:00+11:00'));
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (error) => errs.push(String(error)));
    const readState = () => p.evaluate(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}'));
    const fieldError = (selector) => p.locator(`${selector}`).locator('xpath=../span[contains(@class,"s-number__error")]');
    const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const TODAY = addDays(state.weeks['1'].dates.mon, 4); // 2026-11-20 in the pinned clock

    await p.goto(`${base}/#/settings/profile`, { waitUntil: 'networkidle' });
    await p.waitForSelector('#settingsProfilePanel.active', { timeout: 10000 });
    const heightSel = '#settingsProfilePanel [data-setting-number="heightCm"]';
    const weightSel = '#settingsProfilePanel [data-setting-number="defaultBodyWeight"]';

    // Invalid draft: inline error, no write, Escape restores the committed value.
    await p.fill(heightSel, 'abc');
    await p.press(heightSel, 'Enter');
    await p.waitForTimeout(100);
    ok((await fieldError(heightSel).textContent()) === 'Enter a valid number.'
      && (await fieldError(heightSel).isVisible()) && (await readState()).settings.heightCm == null,
      'height invalid draft shows an inline error and never writes a value');
    await p.fill(heightSel, '');
    await p.press(heightSel, 'Enter');
    await p.waitForTimeout(100);
    ok((await fieldError(heightSel).textContent()) === 'Enter a height.' && (await readState()).settings.heightCm == null,
      'empty height is refused, not saved as zero');
    await p.press(heightSel, 'Escape');
    ok((await p.inputValue(heightSel)) === '' && !(await fieldError(heightSel).isVisible())
      && await p.locator('#settingsOverlay.active').count() === 1,
      'Escape cancels a numeric draft without closing Settings');

    // Decimal entry commits on Enter and keeps focus on the same numeric row.
    await p.fill(heightSel, '175.5');
    await p.press(heightSel, 'Enter');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.heightCm === 175.5);
    ok((await p.inputValue(heightSel)) === '175.5', 'metric height commits from direct decimal entry');
    ok(await p.evaluate(() => {
      const active = document.activeElement;
      return active?.getAttribute?.('data-setting-number') === 'heightCm';
    }), 'committing a numeric field restores focus to its replacement field');
    await p.fill(heightSel, '40');
    await p.press(heightSel, 'Enter');
    await p.waitForTimeout(100);
    ok(/between 50 cm and 300 cm/.test(await fieldError(heightSel).textContent())
      && (await readState()).settings.heightCm === 175.5,
      'out-of-range height shows a unit-aware inline error and keeps the stored value');
    await p.press(heightSel, 'Escape');
    ok((await p.inputValue(heightSel)) === '175.5', 'Escape restores the last committed height');

    // Weight saves today's weigh-in with decimal comma and rejects nonsense.
    await p.fill(weightSel, '78,4');
    await p.press(weightSel, 'Enter');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.defaultBodyWeight === 78.4);
    const weightSaved = await readState();
    ok(weightSaved.bodyWeightLog.some((entry) => entry.date === TODAY && entry.weight === 78.4),
      'body weight saves a dated weigh-in from direct entry');
    await p.fill(weightSel, '0');
    await p.press(weightSel, 'Enter');
    await p.waitForTimeout(100);
    ok(/between 20 kg and 500 kg/.test(await fieldError(weightSel).textContent())
      && (await readState()).settings.defaultBodyWeight === 78.4,
      'zero/out-of-range body weight is refused without overwriting history');
    await p.press(weightSel, 'Escape');
    ok((await p.inputValue(weightSel)) === '78.4', 'Escape reverts an invalid weight draft');

    // Native date control persists ISO dates; clearing stores an optional null.
    const birthSel = '#settingsProfilePanel [data-setting-date="birthDate"]';
    await p.fill(birthSel, '1990-04-12');
    await p.locator(birthSel).dispatchEvent('change');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.birthDate === '1990-04-12');
    ok(true, 'date of birth commits from the native date control');
    await p.fill(birthSel, '');
    await p.locator(birthSel).dispatchEvent('change');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.birthDate == null);
    ok(true, 'clearing an optional date stores null');

    // Progression has its own focused page with direct increment entry.
    await p.goto(`${base}/#/settings/training`, { waitUntil: 'networkidle' });
    await p.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="training.progression"]');
    await p.click('#settingsPageHost [data-action="open-settings-page"][data-context="training.progression"]');
    await p.waitForSelector('#settingsPageHost [data-setting-key="progressionIncrement"]');
    await p.waitForFunction(() => document.querySelector('#settingsPageHost .s-page__title')?.textContent === 'Progression');
    ok((await p.locator('#settingsPageHost .s-page__title').textContent()) === 'Progression', 'Progression renders as its own Settings page');
    ok((await p.locator('#settingsPageHost [data-setting-key="progressionIncrement"]').count()) === 1
      && (await p.locator('#settingsPageHost [data-setting-key="progressionStrategy"]').count()) === 1
      && (await p.locator('#settingsPageHost .s-row[data-setting-key="recoveryAwareProgression"]').count()) === 1,
    'Progression page owns step, strategy/focus and recovery-aware controls');
    const incSel = '#settingsPageHost [data-setting-number="progressionIncrement"]';
    ok((await p.inputValue(incSel)) === '2.5' && /kg/.test(await p.locator(incSel).locator('xpath=..').innerText()),
      'Progression step shows its committed kg value and unit');
    await p.fill(incSel, '3.25');
    await p.press(incSel, 'Enter');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.progressionIncrement === 3.25);
    ok(true, 'Progression step commits a decimal kg value');
    await p.fill(incSel, 'abc');
    await p.press(incSel, 'Enter');
    await p.waitForTimeout(100);
    ok((await fieldError(incSel).textContent()) === 'Enter a valid number.'
      && (await readState()).settings.progressionIncrement === 3.25,
      'invalid progression step shows an inline error and keeps the stored value');
    await p.press(incSel, 'Escape');
    ok((await p.inputValue(incSel)) === '3.25', 'Escape reverts the progression step draft');
    await p.fill(incSel, '4');
    await p.locator(incSel).blur();
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.progressionIncrement === 4);
    ok(true, 'blur commits a direct numeric edit');
    await p.click('#settingsPageHost [data-setting-segment="progressionStrategy"][data-value="linear"]');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.progressionStrategy === 'linear');
    ok(true, 'Progression strategy uses the existing segmented owner');

    await p.goto(`${base}/#/settings/training`, { waitUntil: 'networkidle' });
    await p.waitForSelector('#settingsPageHost [data-action="open-settings-page"][data-context="training.workout"]');
    await p.click('#settingsPageHost [data-action="open-settings-page"][data-context="training.workout"]');
    await p.waitForSelector('#settingsPageHost .s-page');
    ok((await p.locator('#settingsPageHost [data-setting-key="progressionIncrement"]').count()) === 0
      && (await p.locator('#settingsPageHost [data-setting-key="progressionStrategy"]').count()) === 0,
    'Workout page no longer duplicates Progression settings');
    ok((await p.locator('#settingsPageHost .s-stepper, #settingsPageHost [data-setting-step]').count()) === 0,
      'Workout page renders no stepper-only controls');

    // Search finds the Progression page; opening it raises the Workout parent.
    await p.goto(`${base}/#/settings`, { waitUntil: 'networkidle' });
    await p.waitForSelector('#settingsPageHost .s-home');
    await p.fill('#settingsSearch', 'progression');
    await p.waitForSelector('#settingsPageHost [data-action="open-settings-result"][data-context="training.progression"]');
    await p.click('#settingsPageHost [data-action="open-settings-result"][data-context="training.progression"]');
    await p.waitForSelector('#settingsPageHost .s-page');
    ok((await p.locator('#settingsPageHost .s-page__title').textContent()) === 'Progression'
      && (await p.locator('#settingsPageHost .s-back').getAttribute('aria-label')) === 'Back to Settings',
    'search opens Progression and Back returns to the Settings results');

    // Rest alert volume is a percent field stored as a 0..1 fraction.
    await p.goto(`${base}/#/settings/timer-alerts`, { waitUntil: 'networkidle' });
    await p.waitForSelector('#settingsPageHost .s-page');
    const volSel = '#settingsPageHost [data-setting-number="restAlertVolume"]';
    ok((await p.inputValue(volSel)) === '40', 'rest alert volume shows its percent value');
    await p.fill(volSel, '55');
    await p.press(volSel, 'Enter');
    await p.waitForFunction(() => Math.abs((JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.restAlertVolume ?? 0) - 0.55) < 1e-9);
    ok((await p.inputValue(volSel)) === '55', 'rest alert volume commits percent and stores the fraction');
    await p.fill(volSel, '120');
    await p.press(volSel, 'Enter');
    await p.waitForTimeout(100);
    ok(/between 0 % and 100 %/.test(await fieldError(volSel).textContent())
      && Math.abs((await readState()).settings.restAlertVolume - 0.55) < 1e-9,
    'out-of-range rest alert volume is refused with an inline error');
    await p.press(volSel, 'Escape');
    ok((await p.inputValue(volSel)) === '55', 'Escape reverts the rest alert volume draft');

    // Imperial display and ft/in entry convert once into canonical storage.
    await p.goto(`${base}/#/settings/units`, { waitUntil: 'networkidle' });
    await p.waitForSelector('#settingsPageHost .s-page');
    await p.click('#settingsPageHost [data-setting-segment="weightUnit"][data-value="lbs"]');
    await p.waitForTimeout(120);
    await p.click('#settingsPageHost [data-setting-segment="measurementUnit"][data-value="in"]');
    await p.waitForTimeout(120);
    const afterUnit = await readState();
    ok(afterUnit.settings.weightUnit === 'lbs' && afterUnit.settings.measurementUnit === 'in'
      && afterUnit.settings.defaultBodyWeight === 78.4,
    'switching to imperial units is display-only and does not rewrite stored kg');
    await p.goto(`${base}/#/settings/profile`, { waitUntil: 'networkidle' });
    await p.waitForSelector('#settingsProfilePanel.active');
    ok((await p.inputValue(heightSel)) === '69.1', 'stored height displays in inches after the unit switch');
    ok((await p.inputValue(weightSel)) === '172.8', 'stored weight displays in pounds after the unit switch');
    await p.fill(heightSel, '5\'10"');
    await p.press(heightSel, 'Enter');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.heightCm === 177.8);
    ok((await p.inputValue(heightSel)) === '70', 'feet/inches entry stores canonical 177.8 cm and shows 70 in');
    await p.fill(heightSel, '70.5');
    await p.press(heightSel, 'Enter');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('hybrid_engine_v2_state') || '{}')?.settings?.heightCm === 179.1);
    ok((await p.inputValue(heightSel)) === '70.5', 'plain decimal inches convert into canonical cm');
    await p.fill(heightSel, '5\'12"');
    await p.press(heightSel, 'Enter');
    await p.waitForTimeout(100);
    ok(/inches under 12/.test(await fieldError(heightSel).textContent())
      && (await readState()).settings.heightCm === 179.1,
    'invalid feet/inches shows an inline error and keeps stored height');
    await p.press(heightSel, 'Escape');
    ok((await p.inputValue(heightSel)) === '70.5', 'Escape restores the imperial display draft');

    await p.fill(weightSel, '170 lb');
    await p.press(weightSel, 'Enter');
    const convertedWeight = await readState();
    ok(Math.abs(convertedWeight.settings.defaultBodyWeight - 77.11) < 0.02
      && convertedWeight.bodyWeightLog.some((entry) => entry.date === TODAY && Math.abs(entry.weight - 77.11) < 0.02)
      && convertedWeight.bodyWeightLog.some((entry) => entry.date === '2026-11-02' && entry.weight === 80),
    'pound entry converts once to canonical kg for today without rewriting history');
    ok((await p.inputValue(weightSel)) === '170', 'entered pounds display as the stored kg value in lb');
    await p.fill(weightSel, '');
    await p.press(weightSel, 'Enter');
    await p.waitForTimeout(100);
    ok((await fieldError(weightSel).textContent()) === 'Enter a value.'
      && Math.abs((await readState()).settings.defaultBodyWeight - 77.11) < 0.02,
    'empty weight never writes zero or a new weigh-in');

    // Reload keeps the converted values, unit preferences and progression step.
    await p.reload({ waitUntil: 'networkidle' });
    await p.waitForSelector('#settingsProfilePanel.active');
    ok((await p.inputValue(heightSel)) === '70.5' && (await p.inputValue(weightSel)) === '170',
      'converted height and weight persist across reload');
    const reloaded = await readState();
    ok(reloaded.settings.heightCm === 179.1 && reloaded.settings.weightUnit === 'lbs'
      && reloaded.settings.progressionIncrement === 4,
    'canonical storage, display units and progression step all survive reload');
    ok(errs.length === 0, `numeric entry matrix has no page errors (${errs.join('; ') || 'none'})`);
    await ctx.close();
  }

  // Narrow/wide + opposite theme: the same page contract, no overflow.
  for (const [width, theme] of [[320, 'light'], [412, 'dark']]) {
    const ctx = await createBrowserContext(browser, { viewport: { width, height: 844 }, timezoneId: 'Australia/Sydney', colorScheme: theme });
    await ctx.addInitScript(([key, value]) => localStorage.setItem(key, value), ['hybrid_engine_v2_state', JSON.stringify({ ...state, settings: { sex: 'male', ...state.settings, theme } })]);
    await ctx.addInitScript(pinClock, Date.parse('2026-11-20T09:00:00+11:00'));
    const p2 = await ctx.newPage();
    const errs = [];
    p2.on('pageerror', (error) => errs.push(String(error)));
    await p2.goto(base, { waitUntil: 'networkidle' });
    await p2.click('#homeSettingsBtn');
    await p2.waitForSelector('#settingsOverlay.active');
    for (const id of ['training.workout', 'training.timers', 'once.units', 'once.look', 'once.equipment']) {
      await openPage(p2, id);
      const overflow = await p2.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      const rows = await p2.locator('#settingsPageHost .s-row').count();
      ok(!overflow && rows > 0, `${width}px/${theme} ${id}: rows render without overflow`);
      if (id === 'once.units') {
        const colors = await p2.evaluate(() => {
          const node = document.getElementById('settingsThresholdPaceUnit');
          let background = { r: 255, g: 255, b: 255, a: 1 };
          for (let cursor = node; cursor; cursor = cursor.parentElement) {
            const match = getComputedStyle(cursor).backgroundColor.match(/rgba?\(([^)]+)\)/);
            if (!match) continue;
            const parts = match[1].split(/[,/ ]+/).filter(Boolean).map(Number);
            if (parts.length >= 3 && (parts[3] ?? 1) >= 0.95) {
              background = { r: parts[0], g: parts[1], b: parts[2], a: 1 };
              break;
            }
          }
          return { unit: node?.textContent?.trim() || '', colour: node ? getComputedStyle(node).color : '', background: `rgb(${background.r}, ${background.g}, ${background.b})` };
        });
        const ratio = contrastRatio(colors.colour, colors.background);
        ok(colors.unit === '/km' && ratio >= 4.5,
          `${width}px/${theme} pace unit "${colors.unit}" contrast ${ratio}:1`);
      }
      await backToHome(p2);
    }
    ok(errs.length === 0, `${width}px/${theme}: no page errors`);
    await ctx.close();
  }

  // 320px at 200% text: the pace unit and selected preset stay readable and
  // inside their rows.
  {
    const ctx = await createBrowserContext(browser, { viewport: { width: 320, height: 900 }, timezoneId: 'Australia/Sydney', colorScheme: 'light' });
    await ctx.addInitScript(([key, value]) => localStorage.setItem(key, value), ['hybrid_engine_v2_state', JSON.stringify({ ...state, settings: { sex: 'male', ...state.settings, theme: 'light' } })]);
    await ctx.addInitScript(pinClock, Date.parse('2026-11-20T09:00:00+11:00'));
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (error) => errs.push(String(error)));
    await p.goto(base, { waitUntil: 'networkidle' });
    await p.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await p.click('#homeSettingsBtn');
    await p.waitForSelector('#settingsOverlay.active');
    await openPage(p, 'once.units');
    const units = await p.evaluate(() => {
      const suffix = document.getElementById('settingsThresholdPaceUnit');
      const input = document.getElementById('settingsThresholdPace');
      const row = suffix?.closest('.s-row');
      const rect = (node) => node?.getBoundingClientRect();
      return {
        suffix: rect(suffix), input: rect(input), row: rect(row),
        colour: suffix ? getComputedStyle(suffix).color : '',
        background: row ? getComputedStyle(row).backgroundColor : '',
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    ok(units.overflow === 0, `320/200 units: no horizontal overflow (${units.overflow}px)`);
    ok(units.suffix && units.row && units.suffix.right <= units.row.right + 1,
      '320/200 units: /km suffix stays inside the row');
    await backToHome(p);
    await openPage(p, 'training.timers');
    const timers = await p.evaluate(() => {
      const selected = document.querySelector('[data-action="rest-preset"].is-selected');
      const rect = selected?.getBoundingClientRect();
      return {
        text: selected?.textContent?.trim() || '',
        pressed: selected?.getAttribute('aria-pressed') || '',
        height: Math.round(rect?.height || 0),
        inside: !!rect && rect.right <= document.documentElement.clientWidth + 1,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    ok(timers.text === 'Standard' && timers.pressed === 'true', `320/200 timers: Standard is selected (${timers.text}, ${timers.pressed})`);
    ok(timers.height >= 44 && timers.inside, `320/200 timers: selected preset keeps its target and stays on-screen (${timers.height}px)`);
    ok(timers.overflow === 0, `320/200 timers: no horizontal overflow (${timers.overflow}px)`);
    ok(errs.length === 0, `320/200 settings: no page errors (${errs.join(' | ') || 'none'})`);
    await ctx.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
if (failures.length) {
  console.error(`\nsettings-nav-browser-check: ${failures.length} failure(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\nsettings-nav-browser-check: PASS — six directory categories plus profile summary, 13 leaves, search, anchors, units, modules and data.');
