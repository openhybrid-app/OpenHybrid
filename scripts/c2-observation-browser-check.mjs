// =============================================================================
// C2 — OBSERVATION BEFORE MEASUREMENT BROWSER CHECK
//
// Weigh-in:
//   • a new date starts blank; last recorded and goal are separate context;
//   • Use last value is an explicit action and stays editable;
//   • an existing date opens its own value with Save changes;
//   • a date change loads that date or blanks, and preserves the typed draft;
//   • invalid/future dates never fall back to today;
//   • failed persistence keeps the sheet and draft, and reports it.
// W2 everyday feedback:
//   • a one-signal Recovery Stats hero uses the shared "Limited signal" status,
//     never the old "Primed" nervous-system label;
//   • sleep distinguishes no reading, one reading and a real trend, and names
//     self-reported check-ins separately from Health Connect device sleep;
//   • a saved/edited weigh-in confirms the recorded value and unit only after
//     persistence succeeds.
// Wellness (C2 + W1 completion experience):
//   • an untouched form creates no record;
//   • explicit 0 h sleep is stored and distinct from missing;
//   • a successful save shows a compact completed state with the observations,
//     an Edit action and no permanently open form;
//   • saving, unsaved, invalid and failed states are explicit; duplicate
//     clicks create one record; a failed save keeps the draft;
//   • the completed state survives reload and an offline reload, and Home
//     reflects any saved observation (including sleep-only).
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { toCanonicalWeight } from '../js/metrics/weight-unit.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
};
const server = createServer(async (req, res) => {
  try {
    if ((req.url || '').split('?')[0] === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const rel = (req.url || '/') === '/' ? 'index.html'
      : decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const TZ = 'Australia/Sydney';
const TODAY = '2026-11-19';

const failures = [];
const ok = (condition, label) => {
  if (condition) console.log(`  ok · ${label}`);
  else { failures.push(label); console.error(`FAIL: ${label}`); }
};

/** Parse rgb()/rgba() and composite alpha text over its actual card. */
function contrastRatio(fgValue, bgValue) {
  const parse = (value) => {
    const match = String(value).match(/rgba?\(([^)]+)\)/);
    if (!match) return null;
    const parts = match[1].split(/[,/ ]+/).filter(Boolean).map(Number);
    if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return null;
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  };
  const fg = parse(fgValue);
  const bg = parse(bgValue);
  if (!fg || !bg) return null;
  const over = {
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
  };
  const luminance = (c) => {
    const channels = [c.r, c.g, c.b].map((v) => {
      const x = v / 255;
      return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const a = luminance(over);
  const b = luminance(bg);
  return Number(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2));
}

function stateFor({ weightUnit = 'kg', bodyWeightLog = [], wellnessLog = [] } = {}) {
  return {
    schemaVersion: 18,
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    activeActivationId: 'act_c2',
    settings: { sex: 'male',
      name: 'C2', theme: 'light', weightUnit, distanceUnit: 'km', weekStartDay: 'mon',
      onboardingComplete: true, targetWeight: 80,
      modules: { running: true, fasting: true, health: true, recovery: true },
    },
    weeks: {
      '1': {
        activationId: 'act_c2', programId: 'hybrid_engine',
        dates: {}, lifts: {}, runs: {}, runSessions: {}, notes: {}, gymRpe: {}, bodyWeight: {},
        gymStats: {}, liftOrder: {}, liftMeta: {}, sessionStatus: {}, sessionSummary: {},
      },
    },
    bodyWeightLog,
    bodyMeasurements: [],
    wellnessLog,
    healthConnect: { connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [] },
    loadMetrics: { atl: 0, ctl: 0 },
    exerciseStats: {},
  };
}

async function openApp(browser, state, { width = 390, height = 844 } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, timezoneId: TZ, colorScheme: 'light',
  });
  // Seed once per context; a reload must exercise the saved state, not restore
  // the fixture over it.
  await context.addInitScript(([key, value]) => {
    if (!sessionStorage.getItem('__c2_seeded')) {
      localStorage.setItem(key, value);
      sessionStorage.setItem('__c2_seeded', '1');
    }
  }, [STORAGE_KEY, JSON.stringify(state)]);
  await context.addInitScript(pinClock, Date.parse(`${TODAY}T09:00:00+11:00`));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(250);
  return { context, page, errors };
}

async function openWeighIn(page) {
  await page.evaluate(() => {
    const btn = document.createElement('button');
    btn.setAttribute('data-action', 'open-bw-sheet');
    btn.style.display = 'none';
    document.body.appendChild(btn);
    btn.click();
    btn.remove();
  });
  await page.waitForSelector('#bwSheet.active');
}

async function openWellness(page) {
  await page.evaluate(() => {
    const cta = document.createElement('button');
    cta.setAttribute('data-action', 'open-analytics');
    cta.setAttribute('data-context', 'recovery-score');
    cta.style.display = 'none';
    document.body.appendChild(cta);
    cta.click();
    cta.remove();
  });
  await page.waitForSelector('#analytics-recovery.active');
  await page.waitForSelector('#wellnessFormSection .rec-wellness', { timeout: 5000 }).catch(() => {});
  if (!(await page.locator('#wellnessSaveBtn').count()) && !(await page.locator('#wellnessEditBtn').count())) {
    await page.click('#analytics-recovery [data-an-tab="stats"]').catch(() => {});
    await page.waitForSelector('#wellnessSaveBtn, #wellnessEditBtn', { timeout: 5000 });
  }
}

const storedState = (page) => page.evaluate((key) =>
  JSON.parse(localStorage.getItem(key) || '{}'), STORAGE_KEY);

const visibleToast = (page) => page.evaluate(() => {
  const node = document.getElementById('sysToast');
  return node && node.classList.contains('show') ? node.textContent.trim() : '';
});

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

try {
  // ── 1. Blank new weigh-in, explicit context, draft-safe date changes ──────
  {
    const { context, page, errors } = await openApp(browser, stateFor({
      bodyWeightLog: [
        { date: '2026-11-14', weight: 86.4 },
        { date: '2026-11-17', weight: 86.1 },
      ],
    }));
    const initialToast = await page.evaluate(() => {
      const toast = document.getElementById('sysToast');
      return {
        text: (toast?.textContent || '').trim(),
        role: toast?.getAttribute('role') || '',
        live: toast?.getAttribute('aria-live') || '',
        opacity: toast ? getComputedStyle(toast).opacity : '',
      };
    });
    ok(initialToast.text === '', 'the toast starts empty, with no false saved announcement');
    ok(initialToast.role === 'alert' && initialToast.live === 'assertive',
      'the toast remains the assertive live region used by actual events');
    ok(initialToast.opacity === '0', 'the empty toast stays visually hidden');
    await openWeighIn(page);
    const opened = await page.evaluate(() => ({
      weight: document.getElementById('bwSheetWeight')?.value || '',
      title: document.getElementById('bwSheetTitle')?.textContent || '',
      save: document.querySelector('[data-action="save-bw-sheet"]')?.textContent?.trim() || '',
      last: document.getElementById('bwSheetLast')?.textContent || '',
      goal: document.getElementById('bwSheetGoal')?.textContent || '',
      useLast: !document.getElementById('bwSheetUseLast')?.hidden,
    }));
    ok(opened.weight === '', 'a new weigh-in starts blank');
    ok(opened.title === 'Log body weight' && opened.save === 'Log weight', 'a new weigh-in uses log mode');
    ok(/86\.1 kg/.test(opened.last) && /17 Nov/.test(opened.last), 'last recorded is separate and dated');
    ok(/80 kg/.test(opened.goal), 'the goal is separate from the observation');
    ok(opened.useLast, 'Use last value is available');

    await page.click('#bwSheetUseLast');
    ok((await page.locator('#bwSheetWeight').inputValue()) === '86.1', 'Use last value fills the field explicitly');
    await page.fill('#bwSheetWeight', '85.7');

    await page.evaluate(() => {
      const input = document.getElementById('bwSheetDate');
      input.value = '2026-11-17';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    ok((await page.locator('#bwSheetWeight').inputValue()) === '86.1',
      'changing to an existing date loads that date’s record');

    await page.evaluate(() => {
      const input = document.getElementById('bwSheetDate');
      input.value = '2026-11-19';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    ok((await page.locator('#bwSheetWeight').inputValue()) === '85.7',
      'returning to the new date restores the unsaved typed value');

    await page.evaluate(() => {
      const input = document.getElementById('bwSheetDate');
      input.value = '';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    ok((await page.locator('#bwSheetDate').inputValue()) === '2026-11-19',
      'an invalid date reverts instead of becoming today');
    ok((await page.locator('#bwSheetWeight').inputValue()) === '85.7',
      'the invalid-date change keeps the typed draft');

    await page.evaluate(() => {
      const input = document.getElementById('bwSheetDate');
      input.value = '2026-11-20';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    ok((await page.locator('#bwSheetDate').inputValue()) === '2026-11-19',
      'a future date reverts instead of being accepted');

    // Recent Edit is the same draft-safe transition as the date picker.
    await page.click('#bwSheetRecent [data-action="edit-bw-row"][data-date="2026-11-17"]');
    ok((await page.locator('#bwSheetDate').inputValue()) === '2026-11-17'
      && (await page.locator('#bwSheetWeight').inputValue()) === '86.1',
      'recent Edit opens the chosen existing date');

    // Reopening the already-active sheet returns to today and restores the
    // exact unsaved draft rather than clearing it.
    await page.evaluate(() => {
      const btn = document.createElement('button');
      btn.setAttribute('data-action', 'open-bw-sheet');
      btn.style.display = 'none';
      document.body.appendChild(btn);
      btn.click();
      btn.remove();
    });
    ok((await page.locator('#bwSheetDate').inputValue()) === '2026-11-19'
      && (await page.locator('#bwSheetWeight').inputValue()) === '85.7',
      'reopening an active sheet restores the exact per-date draft');

    // The save path itself must not fall back to today when the date field is
    // malformed/future (programmatic or stale input).
    await page.evaluate(() => { document.getElementById('bwSheetDate').value = ''; });
    await page.click('[data-action="save-bw-sheet"]');
    await page.waitForTimeout(250);
    let invalidSave = await page.evaluate((key) => {
      const state = JSON.parse(localStorage.getItem(key) || '{}');
      const toast = document.getElementById('sysToast');
      return {
        today: state.bodyWeightLog?.some((entry) => entry.date === '2026-11-19') || false,
        open: document.getElementById('bwSheet')?.classList.contains('active'),
        toast: toast && toast.classList.contains('show') ? toast.textContent.trim() : '',
      };
    }, STORAGE_KEY);
    ok(!invalidSave.today && invalidSave.open, 'an invalid date cannot silently save as today');
    ok(/valid date|today or earlier/i.test(invalidSave.toast),
      `the invalid save date is explained (${invalidSave.toast})`);

    await page.evaluate(() => { document.getElementById('bwSheetDate').value = '2026-11-20'; });
    await page.click('[data-action="save-bw-sheet"]');
    await page.waitForTimeout(250);
    invalidSave = await page.evaluate((key) => {
      const state = JSON.parse(localStorage.getItem(key) || '{}');
      return {
        future: state.bodyWeightLog?.some((entry) => entry.date === '2026-11-20') || false,
        today: state.bodyWeightLog?.some((entry) => entry.date === '2026-11-19') || false,
      };
    }, STORAGE_KEY);
    ok(!invalidSave.future && !invalidSave.today, 'a future save date writes nothing');

    await page.evaluate(() => { document.getElementById('bwSheetDate').value = '2026-11-19'; });
    await page.click('[data-action="save-bw-sheet"]');
    await page.waitForFunction((key) => {
      const state = JSON.parse(localStorage.getItem(key) || '{}');
      return state.bodyWeightLog?.some((entry) => entry.date === '2026-11-19' && entry.weight === 85.7);
    }, STORAGE_KEY);
    ok(true, 'the new weigh-in saves in canonical kilograms');
    const loggedToast = await visibleToast(page);
    ok(/weight logged/i.test(loggedToast) && /85\.7 kg/.test(loggedToast) && /19 Nov/.test(loggedToast),
      `a successful weigh-in confirms the recorded value and unit (${loggedToast})`);
    await page.waitForFunction(() => !document.getElementById('bwSheet')?.classList.contains('active'));

    await openWeighIn(page);
    ok((await page.locator('#bwSheetWeight').inputValue()) === '85.7', 'reopening the date loads the saved value');
    ok((await page.locator('#bwSheetTitle').innerText()) === 'Edit weigh-in', 'an existing date opens in edit mode');
    const saveLabel = await page.locator('[data-action="save-bw-sheet"]').innerText();
    ok(/save changes/i.test(saveLabel), 'an existing date offers Save changes');
    await page.fill('#bwSheetWeight', '85.6');
    await page.click('[data-action="save-bw-sheet"]');
    await page.waitForFunction((key) => {
      const state = JSON.parse(localStorage.getItem(key) || '{}');
      const rows = state.bodyWeightLog?.filter((entry) => entry.date === '2026-11-19') || [];
      return rows.length === 1 && rows[0].weight === 85.6;
    }, STORAGE_KEY);
    ok(true, 'editing a dated weigh-in updates exactly one record');
    const updatedToast = await visibleToast(page);
    ok(/weight updated/i.test(updatedToast) && /85\.6 kg/.test(updatedToast) && /19 Nov/.test(updatedToast),
      `an edited weigh-in confirms the updated value and unit (${updatedToast})`);
    await page.waitForFunction(() => !document.getElementById('bwSheet')?.classList.contains('active'));

    await page.reload({ waitUntil: 'networkidle' });
    await openWeighIn(page);
    ok((await page.locator('#bwSheetWeight').inputValue()) === '85.6'
      && (await page.locator('#bwSheetTitle').innerText()) === 'Edit weigh-in',
      'the saved weigh-in survives a reload as an editable dated record');

    await page.evaluate(() => {
      const input = document.getElementById('bwSheetDate');
      input.value = '2026-11-16';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.fill('#bwSheetWeight', '84');
    await page.click('#bwSheet .sheet-close-btn');
    await page.waitForFunction(() => !document.getElementById('bwSheet')?.classList.contains('active'));
    const cancelled = await storedState(page);
    ok(!cancelled.bodyWeightLog?.some((entry) => entry.date === '2026-11-16'),
      'closing the weigh-in sheet cancels without writing a draft');
    ok(errors.length === 0, `no page errors after the weigh-in flow (${errors.join(' | ') || 'none'})`);
    await context.close();
  }

  // ── 2. Persistence failure keeps the weigh-in sheet and typed draft ───────
  {
    const { context, page, errors } = await openApp(browser, stateFor({
      bodyWeightLog: [{ date: '2026-11-17', weight: 86.1 }],
    }));
    await openWeighIn(page);
    await page.evaluate(() => {
      const input = document.getElementById('bwSheetDate');
      input.value = '2026-11-16';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.fill('#bwSheetWeight', '84');
    await page.evaluate((key) => {
      window.__c2OriginalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function setItem(name, value) {
        if (name === key) throw new Error('quota');
        return window.__c2OriginalSetItem.call(this, name, value);
      };
    }, STORAGE_KEY);
    await page.click('[data-action="save-bw-sheet"]');
    await page.waitForTimeout(450);
    const failed = await page.evaluate((key) => {
      const state = JSON.parse(localStorage.getItem(key) || '{}');
      const toast = document.getElementById('sysToast');
      return {
        open: document.getElementById('bwSheet')?.classList.contains('active'),
        weight: document.getElementById('bwSheetWeight')?.value || '',
        stored: state.bodyWeightLog?.some((entry) => entry.date === '2026-11-16') || false,
        toast: toast && toast.classList.contains('show') ? toast.textContent.trim() : '',
      };
    }, STORAGE_KEY);
    ok(failed.open, 'a failed weigh-in save keeps the sheet open');
    ok(failed.weight === '84', 'a failed weigh-in save preserves the typed draft');
    ok(!failed.stored, 'a failed weigh-in save writes no record');
    ok(/not saved|storage is full/i.test(failed.toast), `the failed weigh-in save is reported (${failed.toast})`);
    ok(!/weight logged|weight updated/i.test(failed.toast), 'a failed weigh-in never shows success');
    await page.evaluate(() => { Storage.prototype.setItem = window.__c2OriginalSetItem; });
    ok(errors.length === 0, `no page errors after the failed weigh-in save (${errors.join(' | ') || 'none'})`);
    await context.close();
  }

  // ── 3. Imperial entry round-trips to canonical kilograms ─────────────────
  {
    const { context, page, errors } = await openApp(browser, stateFor({ weightUnit: 'lbs' }));
    await openWeighIn(page);
    ok((await page.locator('#bwSheetUnit').innerText()) === 'lbs', 'the imperial sheet names lbs');
    await page.fill('#bwSheetWeight', '187.4');
    await page.click('[data-action="save-bw-sheet"]');
    await page.waitForFunction((key) => {
      const state = JSON.parse(localStorage.getItem(key) || '{}');
      return state.bodyWeightLog?.some((entry) => entry.date === '2026-11-19');
    }, STORAGE_KEY);
    const stored = (await storedState(page)).bodyWeightLog.find((entry) => entry.date === '2026-11-19');
    const expected = toCanonicalWeight(187.4, 'lbs');
    ok(Math.abs(Number(stored.weight) - expected) < 1e-9,
      `187.4 lb persists as the canonical kilogram value (${stored.weight})`);
    const imperialToast = await visibleToast(page);
    ok(/weight logged/i.test(imperialToast) && /187\.4 lb/.test(imperialToast),
      `the imperial confirmation names the entered unit (${imperialToast})`);
    ok(errors.length === 0, `no page errors in the imperial flow (${errors.join(' | ') || 'none'})`);
    await context.close();
  }

  // ── 4. Wellness: compact completion, zero/missing, edit, failure, offline ──
  {
    const { context, page, errors } = await openApp(browser, stateFor());
    await openWellness(page);
    const readSaved = () => page.evaluate(() => ({
      saved: !!document.querySelector('#wellnessFormSection .rec-wellness--saved'),
      title: document.querySelector('#wellnessFormSection .rec-wellness__saved-title')?.textContent?.trim() || '',
      rows: [...document.querySelectorAll('#wellnessFormSection .rec-wellness__observation')].map((row) => ({
        label: row.querySelector('dt')?.textContent?.trim() || '',
        value: row.querySelector('dd')?.textContent?.trim() || '',
      })),
      edit: !!document.getElementById('wellnessEditBtn'),
      form: !!document.getElementById('wellnessSaveBtn'),
    }));
    const readStatus = () => page.locator('#wellnessFormStatus').innerText().catch(() => '');
    const toastText = () => page.evaluate(() => {
      const node = document.getElementById('sysToast');
      return node && node.classList.contains('show') ? node.textContent.trim() : '';
    });

    const before = await page.evaluate(() => ({
      sleep: document.getElementById('wellnessSleepInput')?.value || '',
      pressed: document.querySelectorAll('#wellnessFormSection [data-wellness][aria-pressed="true"]').length,
      status: document.getElementById('wellnessFormStatus')?.textContent?.trim() || '',
    }));
    ok(before.sleep === '' && before.pressed === 0, 'a new check-in starts unanswered');
    ok(/not saved yet/i.test(before.status), `a new check-in states it is unsaved (${before.status})`);

    await page.evaluate(() => document.getElementById('wellnessSaveBtn')?.click());
    await page.waitForTimeout(250);
    let state = await storedState(page);
    let toast = await toastText();
    ok((state.wellnessLog || []).length === 0, 'an untouched wellness form creates no record');
    ok(/at least one observation/i.test(toast), `the empty check-in is explained (${toast})`);
    ok(/at least one observation/i.test(await readStatus()), 'the empty check-in is explained inline');

    await page.fill('#wellnessSleepInput', '0');
    // A double click must still create one record and the first save must be
    // guarded by the disabled/saving state.
    await page.evaluate(() => {
      const btn = document.getElementById('wellnessSaveBtn');
      btn?.click();
      btn?.click();
    });
    await page.waitForSelector('#wellnessEditBtn', { timeout: 5000 });
    state = await storedState(page);
    let entry = state.wellnessLog.find((row) => row.date === TODAY);
    ok(entry?.sleep === 0 && entry?.sleepObserved === true,
      'explicit zero sleep is stored as zero with an observation marker');
    ok(!Object.hasOwn(entry || {}, 'mood') && !Object.hasOwn(entry || {}, 'soreness'),
      'unanswered ratings are omitted, not written as zero');
    ok(state.wellnessLog.filter((row) => row.date === TODAY).length === 1,
      'double-clicking Save creates exactly one check-in');
    let saved = await readSaved();
    ok(saved.saved && /saved for today/i.test(saved.title), 'a successful save shows the compact saved state');
    ok(saved.rows.some((row) => row.label === 'Sleep' && row.value === '0 h'),
      'the compact state shows explicit zero sleep');
    ok(!saved.form, 'the completed form is not left open');
    ok(saved.edit, 'Edit check-in is available in the saved state');

    // The legacy light-mode analytics rule paints every #analytics-recovery p
    // rgba(0,0,0,.45)!important. Assert the W1 states keep their semantic
    // colours after the real cascade, and measure the painted contrast.
    const savedColours = await page.evaluate(() => {
      const token = (name) => {
        const el = document.createElement('span');
        el.style.color = `var(${name})`;
        document.body.appendChild(el);
        const value = getComputedStyle(el).color;
        el.remove();
        return value;
      };
      const card = document.querySelector('#wellnessFormSection .rec-card');
      return {
        bg: card ? getComputedStyle(card).backgroundColor : '',
        title: getComputedStyle(document.querySelector('.rec-wellness__saved-title')).color,
        date: getComputedStyle(document.querySelector('.rec-wellness__saved-date')).color,
        tokens: { success: token('--success-text'), text2: token('--text-2') },
      };
    });
    ok(savedColours.title === savedColours.tokens.success,
      `saved confirmation uses --success-text (${savedColours.title})`);
    ok(savedColours.date === savedColours.tokens.text2,
      `saved date uses --text-2 (${savedColours.date})`);
    ok(contrastRatio(savedColours.title, savedColours.bg) >= 4.5,
      `saved confirmation contrast is AA (${contrastRatio(savedColours.title, savedColours.bg)}:1)`);
    ok(contrastRatio(savedColours.date, savedColours.bg) >= 4.5,
      `saved date contrast is AA (${contrastRatio(savedColours.date, savedColours.bg)}:1)`);

    await page.click('#wellnessEditBtn');
    await page.waitForSelector('#wellnessSleepInput');
    ok((await page.locator('#wellnessSleepInput').inputValue()) === '0',
      'Edit opens the saved sleep value');
    ok(/editing today/i.test(await readStatus()), 'Edit shows the editing state');
    const editColours = await page.evaluate(() => {
      const token = (name) => {
        const el = document.createElement('span');
        el.style.color = `var(${name})`;
        document.body.appendChild(el);
        const value = getComputedStyle(el).color;
        el.remove();
        return value;
      };
      const card = document.querySelector('#wellnessFormSection .rec-card');
      return {
        bg: card ? getComputedStyle(card).backgroundColor : '',
        status: getComputedStyle(document.getElementById('wellnessFormStatus')).color,
        hint: getComputedStyle(document.querySelector('.rec-wellness__hint')).color,
        tokens: { text2: token('--text-2') },
      };
    });
    ok(editColours.status === editColours.tokens.text2,
      `neutral form status uses --text-2 (${editColours.status})`);
    ok(editColours.hint === editColours.tokens.text2,
      `check-in hint uses --text-2 (${editColours.hint})`);
    ok(contrastRatio(editColours.status, editColours.bg) >= 4.5,
      `neutral form status contrast is AA (${contrastRatio(editColours.status, editColours.bg)}:1)`);
    ok(contrastRatio(editColours.hint, editColours.bg) >= 4.5,
      `check-in hint contrast is AA (${contrastRatio(editColours.hint, editColours.bg)}:1)`);
    await page.click('#wellnessMoodBtns [data-wellness="mood"][data-val="4"]');
    ok(/unsaved changes/i.test(await readStatus()), 'a change shows the unsaved state');
    await page.click('#wellnessSaveBtn');
    await page.waitForSelector('#wellnessEditBtn', { timeout: 5000 });
    state = await storedState(page);
    entry = state.wellnessLog.find((row) => row.date === TODAY);
    ok(entry?.sleep === 0 && entry?.mood === 4 && !Object.hasOwn(entry || {}, 'soreness'),
      'saving a rating keeps the explicit zero and leaves soreness missing');
    saved = await readSaved();
    ok(saved.rows.some((row) => row.label === 'Sleep' && row.value === '0 h')
      && saved.rows.some((row) => row.label === 'Mood' && row.value === '4 / 5'),
      'the compact state lists the saved observations');
    ok(!saved.rows.some((row) => row.label === 'Soreness'), 'unanswered soreness is not shown as zero');

    await page.reload({ waitUntil: 'networkidle' });
    await openWellness(page);
    saved = await readSaved();
    ok(saved.saved && saved.rows.some((row) => row.label === 'Mood' && row.value === '4 / 5'),
      'the completed check-in survives reload');
    await page.click('#wellnessEditBtn');
    await page.waitForSelector('#wellnessSleepInput');
    ok((await page.locator('#wellnessSleepInput').inputValue()) === '0'
      && await page.locator('#wellnessMoodBtns [data-wellness="mood"][data-val="4"]').getAttribute('aria-pressed') === 'true',
      'Edit restores the saved values after reload');
    await page.click('#wellnessCancelBtn');
    await page.waitForSelector('#wellnessEditBtn');
    ok((await readSaved()).saved, 'Cancel returns to the compact saved state');

    await page.click('#wellnessEditBtn');
    await page.waitForSelector('#wellnessSleepInput');
    await page.evaluate(() => {
      const input = document.getElementById('wellnessSleepInput');
      // Direct assignment bypasses the app-wide max clamp so the validator is
      // exercised, just as a pasted/imported invalid value would be.
      if (input) input.value = '13';
      document.getElementById('wellnessSaveBtn')?.click();
    });
    await page.waitForTimeout(250);
    state = await storedState(page);
    toast = await toastText();
    ok(state.wellnessLog.find((row) => row.date === TODAY)?.sleep === 0,
      'invalid sleep does not rewrite the stored observation');
    ok((await page.locator('#wellnessSleepInput').inputValue()) === '13', 'invalid sleep keeps the typed draft');
    ok(/between 0 and 12/i.test(toast), `invalid sleep is explained (${toast})`);
    ok(/between 0 and 12/i.test(await readStatus()), 'invalid sleep is explained inline');
    ok(await page.locator('#wellnessSleepInput').getAttribute('aria-invalid') === 'true',
      'invalid sleep marks the field invalid');
    const invalidColours = await page.evaluate(() => {
      const token = (name) => {
        const el = document.createElement('span');
        el.style.color = `var(${name})`;
        document.body.appendChild(el);
        const value = getComputedStyle(el).color;
        el.remove();
        return value;
      };
      const card = document.querySelector('#wellnessFormSection .rec-card');
      return {
        bg: card ? getComputedStyle(card).backgroundColor : '',
        status: getComputedStyle(document.getElementById('wellnessFormStatus')).color,
        danger: token('--danger-text'),
      };
    });
    ok(invalidColours.status === invalidColours.danger,
      `invalid-state copy uses --danger-text (${invalidColours.status})`);
    ok(contrastRatio(invalidColours.status, invalidColours.bg) >= 4.5,
      `invalid-state contrast is AA (${contrastRatio(invalidColours.status, invalidColours.bg)}:1)`);

    await page.fill('#wellnessSleepInput', '');
    await page.evaluate(() => document.getElementById('wellnessSaveBtn')?.click());
    await page.waitForSelector('#wellnessEditBtn', { timeout: 5000 });
    state = await storedState(page);
    entry = state.wellnessLog.find((row) => row.date === TODAY);
    ok(entry && entry.mood === 4 && !Object.hasOwn(entry, 'sleep'),
      'clearing sleep removes it while keeping the answered rating');
    saved = await readSaved();
    ok(!saved.rows.some((row) => row.label === 'Sleep'), 'the compact state omits the cleared sleep');
    ok(saved.rows.some((row) => row.label === 'Mood' && row.value === '4 / 5'),
      'the compact state keeps the answered mood');

    await page.click('#wellnessEditBtn');
    await page.waitForSelector('#wellnessSleepInput');
    await page.click('#wellnessMoodBtns [data-wellness="mood"][data-val="5"]');
    await page.evaluate((key) => {
      window.__c2OriginalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function setItem(name, value) {
        if (name === key) throw new Error('quota');
        return window.__c2OriginalSetItem.call(this, name, value);
      };
    }, STORAGE_KEY);
    await page.evaluate(() => document.getElementById('wellnessSaveBtn')?.click());
    await page.waitForTimeout(450);
    state = await storedState(page);
    toast = await toastText();
    ok(state.wellnessLog.find((row) => row.date === TODAY)?.mood === 4,
      'a failed wellness save does not rewrite the stored check-in');
    ok(await page.locator('#wellnessMoodBtns [data-wellness="mood"][data-val="5"]').getAttribute('aria-pressed') === 'true',
      'a failed wellness save keeps the selected draft');
    ok(/not saved|storage is full/i.test(toast), `the failed wellness save is reported (${toast})`);
    ok(/couldn’t save/i.test(await readStatus()), 'the failed save is stated inline');
    const failedColours = await page.evaluate(() => {
      const token = (name) => {
        const el = document.createElement('span');
        el.style.color = `var(${name})`;
        document.body.appendChild(el);
        const value = getComputedStyle(el).color;
        el.remove();
        return value;
      };
      const card = document.querySelector('#wellnessFormSection .rec-card');
      return {
        bg: card ? getComputedStyle(card).backgroundColor : '',
        status: getComputedStyle(document.getElementById('wellnessFormStatus')).color,
        danger: token('--danger-text'),
      };
    });
    ok(failedColours.status === failedColours.danger,
      `failed-save copy uses --danger-text (${failedColours.status})`);
    ok(contrastRatio(failedColours.status, failedColours.bg) >= 4.5,
      `failed-save contrast is AA (${contrastRatio(failedColours.status, failedColours.bg)}:1)`);
    ok(!(await page.locator('#wellnessSaveBtn').isDisabled()), 'the save control is usable again after failure');
    await page.evaluate(() => { Storage.prototype.setItem = window.__c2OriginalSetItem; });
    await page.click('#wellnessCancelBtn');
    await page.waitForSelector('#wellnessEditBtn');
    saved = await readSaved();
    ok(saved.saved && saved.rows.some((row) => row.label === 'Mood' && row.value === '4 / 5'),
      'Cancel after a failure returns to the last saved observations');

    // Offline reload: the installed worker must serve the shell, and the saved
    // check-in must still render as the compact completed state.
    await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), null, { timeout: 30000 }).catch(() => {});
    const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker?.controller));
    ok(controlled, 'the installed worker controls the page before the offline reload');
    if (controlled) {
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#view-home.active', { timeout: 60000 });
      await openWellness(page);
      saved = await readSaved();
      ok(saved.saved && saved.rows.some((row) => row.label === 'Mood' && row.value === '4 / 5'),
        'offline reload retains the completed check-in');
      await context.setOffline(false);
    }

    await page.evaluate(() => document.querySelector('.nav-item[data-target="home"]')?.click());
    await page.waitForSelector('#view-home.active', { timeout: 15000 });
    await page.waitForTimeout(300);
    const homeCheckin = await page.evaluate(() => ({
      sub: document.getElementById('qaCheckinSub')?.textContent?.trim() || '',
      done: document.getElementById('qaCheckin')?.classList.contains('home-quick-btn--done') || false,
      aria: document.getElementById('qaCheckin')?.getAttribute('aria-label') || '',
    }));
    ok(/✓ Done today/.test(homeCheckin.sub) && homeCheckin.done,
      'Home reflects the completed check-in on return');
    ok(/done today/i.test(homeCheckin.aria), 'the Home check-in action announces its done state');

    ok(errors.length === 0, `no page errors in the wellness flow (${errors.join(' | ') || 'none'})`);
    await context.close();
  }

  // ── 4b. Imported numeric-string ratings survive an unrelated edit ────────
  {
    const { context, page, errors } = await openApp(browser, stateFor({
      wellnessLog: [{ date: TODAY, sleep: '7.5', mood: '4', soreness: '2' }],
    }));
    await openWellness(page);
    const imported = await page.evaluate(() => ({
      saved: !!document.querySelector('#wellnessFormSection .rec-wellness--saved'),
      edit: !!document.getElementById('wellnessEditBtn'),
      rows: [...document.querySelectorAll('#wellnessFormSection .rec-wellness__observation')].map((row) => ({
        label: row.querySelector('dt')?.textContent?.trim() || '',
        value: row.querySelector('dd')?.textContent?.trim() || '',
      })),
    }));
    ok(imported.saved && imported.edit, 'an imported check-in opens in its compact completed state');
    ok(imported.rows.some((row) => row.label === 'Sleep' && row.value === '7.5 h')
      && imported.rows.some((row) => row.label === 'Mood' && row.value === '4 / 5')
      && imported.rows.some((row) => row.label === 'Soreness' && row.value === '2 / 5'),
      'numeric-string notes render as the existing check-in');
    await page.click('#wellnessEditBtn');
    await page.waitForSelector('#wellnessSleepInput');
    const importedForm = await page.evaluate(() => ({
      sleep: document.getElementById('wellnessSleepInput')?.value || '',
      mood: document.querySelector('#wellnessMoodBtns [data-wellness="mood"][aria-pressed="true"]')?.dataset.val || '',
      soreness: document.querySelector('#wellnessSorenessBtns [data-wellness="soreness"][aria-pressed="true"]')?.dataset.val || '',
      save: document.getElementById('wellnessSaveBtn')?.textContent || '',
    }));
    ok(importedForm.sleep === '7.5' && importedForm.mood === '4' && importedForm.soreness === '2',
      'Edit renders the imported numeric-string values');
    ok(/save changes/i.test(importedForm.save), 'an imported check-in opens in edit mode');

    await page.fill('#wellnessSleepInput', '8');
    await page.evaluate(() => document.getElementById('wellnessSaveBtn')?.click());
    await page.waitForSelector('#wellnessEditBtn', { timeout: 5000 });
    await page.waitForFunction((key) => {
      const state = JSON.parse(localStorage.getItem(key) || '{}');
      const row = state.wellnessLog?.find((entry) => entry.date === '2026-11-19');
      return row?.sleep === 8 && row?.mood === 4 && row?.soreness === 2;
    }, STORAGE_KEY);
    ok(true, 'editing sleep preserves imported mood and soreness ratings');
    const importedSaved = await page.evaluate(() => ({
      sleep: [...document.querySelectorAll('#wellnessFormSection .rec-wellness__observation')]
        .find((row) => row.querySelector('dt')?.textContent?.trim() === 'Sleep')?.querySelector('dd')?.textContent?.trim() || '',
    }));
    ok(importedSaved.sleep === '8 h', 'the compact state updates the edited imported sleep');
    ok(errors.length === 0, `no page errors after the imported rating edit (${errors.join(' | ') || 'none'})`);
    await context.close();
  }

  // ── 4c. 320px at 200% text: the compact check-in and Edit form reflow ────
  {
    const { context, page, errors } = await openApp(browser, stateFor({
      wellnessLog: [{ date: TODAY, sleep: 7.5, mood: 4, soreness: 2 }],
    }), { width: 320, height: 900 });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await openWellness(page);
    await page.waitForSelector('#wellnessEditBtn');
    const savedLayout = await page.evaluate(() => {
      const card = document.querySelector('#wellnessFormSection .rec-wellness--saved');
      const edit = document.getElementById('wellnessEditBtn');
      const rows = [...document.querySelectorAll('#wellnessFormSection .rec-wellness__observation')];
      const rect = card?.getBoundingClientRect();
      return {
        docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        insideViewport: !!rect && rect.left >= -1 && rect.right <= window.innerWidth + 1,
        editHeight: edit?.getBoundingClientRect().height || 0,
        rows: rows.length,
        rowText: rows.map((row) => `${row.querySelector('dt')?.textContent?.trim() || ''} ${row.querySelector('dd')?.textContent?.trim() || ''}`).join(' | '),
        formAbsent: !document.getElementById('wellnessSleepInput'),
      };
    });
    ok(savedLayout.docOverflow === 0, `320/200 compact check-in has no horizontal overflow (${savedLayout.docOverflow}px)`);
    ok(savedLayout.insideViewport, '320/200 compact check-in stays inside the viewport');
    ok(savedLayout.editHeight >= 44, `320/200 Edit check-in keeps a 44px target (${savedLayout.editHeight}px)`);
    ok(savedLayout.rows === 3 && /Sleep 7\.5 h/.test(savedLayout.rowText)
      && /Mood 4 \/ 5/.test(savedLayout.rowText) && /Soreness 2 \/ 5/.test(savedLayout.rowText),
      `320/200 compact check-in lists the observations (${savedLayout.rowText})`);
    ok(savedLayout.formAbsent, '320/200 completed check-in does not leave the form open');

    await page.click('#wellnessEditBtn');
    await page.waitForSelector('#wellnessSleepInput');
    const editLayout = await page.evaluate(() => {
      const card = document.querySelector('#wellnessFormSection .rec-wellness');
      const save = document.getElementById('wellnessSaveBtn');
      const cancel = document.getElementById('wellnessCancelBtn');
      const rect = card?.getBoundingClientRect();
      return {
        docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        insideViewport: !!rect && rect.left >= -1 && rect.right <= window.innerWidth + 1,
        saveHeight: save?.getBoundingClientRect().height || 0,
        cancelHeight: cancel?.getBoundingClientRect().height || 0,
        status: document.getElementById('wellnessFormStatus')?.textContent?.trim() || '',
      };
    });
    ok(editLayout.docOverflow === 0, `320/200 edit form has no horizontal overflow (${editLayout.docOverflow}px)`);
    ok(editLayout.insideViewport, '320/200 edit form stays inside the viewport');
    ok(editLayout.saveHeight >= 48 && editLayout.cancelHeight >= 44,
      `320/200 edit actions keep their targets (${editLayout.saveHeight}/${editLayout.cancelHeight})`);
    ok(/editing today/i.test(editLayout.status), `320/200 edit form states its mode (${editLayout.status})`);
    await page.click('#wellnessCancelBtn');
    await page.waitForSelector('#wellnessEditBtn');
    ok(true, '320/200 Cancel returns to the compact completed state');
    ok(errors.length === 0, `no page errors at 320/200 wellness (${errors.join(' | ') || 'none'})`);
    await context.close();
  }

  // ── 4d. W2a: one-signal Recovery summary stays honest and non-medical ─────
  {
    const state = stateFor();
    state.healthConnect = {
      connected: true,
      hrv: [{ date: '2026-11-17', rmssd: 60 }, { date: '2026-11-18', rmssd: 80 }],
      restingHR: [], sleep: [], steps: [], vo2max: [],
    };
    const { context, page, errors } = await openApp(browser, state);
    await openWellness(page);
    const hero = await page.evaluate(() => {
      const dashboard = document.getElementById('readinessDashboard');
      return {
        status: dashboard?.querySelector('.rc-summary__status')?.textContent?.trim() || '',
        text: dashboard?.innerText.replace(/\s+/g, ' ').trim() || '',
        score: dashboard?.querySelector('.rc-score__number')?.textContent?.trim() || '',
        range: !!dashboard?.querySelector('.rc-range'),
        oldRing: !!document.getElementById('recoveryReadinessRing') || !!document.getElementById('readinessRingContainer'),
        oldTabs: document.querySelectorAll('#analytics-recovery [data-an-tab]').length,
      };
    });
    ok(hero.status === 'Limited signal', `W2a one-signal summary says Limited signal (${hero.status})`);
    ok(!/primed/i.test(hero.status), 'W2a the one-signal summary is not labelled Primed');
    ok(/Based on HRV/i.test(hero.text) && /add a check-in|fuller picture/i.test(hero.text),
      `W2a the summary explains the limited evidence (${hero.text.slice(0, 140)})`);
    ok(!hero.score && !hero.range && !/\/ 100/.test(hero.text),
      'W2a one signal never shows a precise score or range indicator');
    ok(!hero.oldRing && hero.oldTabs === 0, 'W2a the oversized gauge and Overview/Stats tabs are gone');
    const colours = await page.evaluate(() => {
      const token = (name) => {
        const el = document.createElement('span');
        el.style.color = `var(${name})`;
        document.body.appendChild(el);
        const value = getComputedStyle(el).color;
        el.remove();
        return value;
      };
      const dashboard = document.getElementById('readinessDashboard');
      const status = dashboard?.querySelector('.rc-summary__status');
      const text = dashboard?.querySelector('.rc-summary__text');
      return {
        bg: getComputedStyle(dashboard).backgroundColor,
        status: status ? getComputedStyle(status).color : '',
        text: text ? getComputedStyle(text).color : '',
        primary: token('--text'),
        secondary: token('--text-2'),
      };
    });
    ok(colours.status === colours.primary, `W2a limited status uses primary ink (${colours.status})`);
    ok(colours.text === colours.primary || colours.text === colours.secondary, `W2a limited explanation uses readable studio ink (${colours.text})`);
    ok(errors.length === 0, `no page errors on the one-signal summary (${errors.join(' | ') || 'none'})`);
    await context.close();
  }

  // ── 4e. W2b: sleep detail distinguishes zero, one and a real trend ───────
  for (const scenario of [
    { label: 'no readings', wellness: [], expect: 'No check-ins', trend: false },
    { label: 'one reading', wellness: [{ date: TODAY, sleep: 7.5, mood: 4, soreness: 2 }], expect: '7.5 h', trend: false },
    {
      label: 'three readings',
      wellness: [
        { date: '2026-11-10', sleep: 6.5, mood: 3, soreness: 4 },
        { date: '2026-11-18', sleep: 8, mood: 3, soreness: 3 },
        { date: TODAY, sleep: 7.5, mood: 4, soreness: 2 },
      ],
      expect: '7.5 h', trend: true,
    },
  ]) {
    const { context, page, errors } = await openApp(browser, stateFor({ wellnessLog: scenario.wellness }));
    await page.evaluate(() => {
      const cta = document.createElement('button');
      cta.setAttribute('data-action', 'open-analytics');
      cta.setAttribute('data-context', 'recovery-metric');
      cta.setAttribute('data-entity', 'recovery.sleep');
      cta.setAttribute('data-entity-name', 'Sleep');
      cta.style.display = 'none';
      document.body.appendChild(cta);
      cta.click();
      cta.remove();
    });
    await page.waitForSelector('#analytics-recovery-metric.active');
    await page.waitForTimeout(200);
    const sleep = await page.evaluate(() => {
      const root = document.getElementById('recoveryMetricDetail');
      return {
        title: root?.querySelector('h2')?.textContent?.trim() || '',
        value: root?.querySelector('.rm-latest')?.textContent?.trim() || '',
        text: root?.innerText.replace(/\s+/g, ' ').trim() || '',
        source: root?.querySelector('.rm-head__source')?.textContent?.trim() || '',
        chartLine: !!root?.querySelector('.rm-chart[data-ichart] svg path'),
        chartEmpty: /Not enough readings yet/.test(root?.textContent || ''),
        confidence: [...(root?.querySelectorAll('.metric-method div') || [])].map((d) => d.textContent).find((t) => /Confidence/.test(t || '')) || '',
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    ok(sleep.title === 'Sleep', `W2b ${scenario.label} opens Sleep detail (${sleep.title})`);
    ok(sleep.text.includes(scenario.expect), `W2b ${scenario.label} states its own value (${sleep.value})`);
    ok(/Daily wellness check-ins|Wellness check-in|Garmin Connect \/ Health Connect/.test(sleep.source) && (scenario.expect === 'No check-ins' || /Updated/.test(sleep.source)),
      `W2b ${scenario.label} names source and last updated time (${sleep.source})`);
    ok(sleep.chartLine === scenario.trend && sleep.chartEmpty === !scenario.trend,
      `W2b ${scenario.label} ${scenario.trend ? 'renders a real trend' : 'does not invent a trend'}`);
    ok(/Self-reported/.test(sleep.confidence), `W2b ${scenario.label} labels self-reported confidence (${sleep.confidence})`);
    ok(!/NaN|Infinity|undefined/.test(sleep.text), `W2b ${scenario.label} has no invalid numbers`);
    ok(sleep.overflow <= 1, `W2b ${scenario.label} has no horizontal overflow (${sleep.overflow}px)`);
    ok(errors.length === 0, `no page errors in the ${scenario.label} sleep state (${errors.join(' | ') || 'none'})`);
    await context.close();
  }

  // ── 5. 320px at 200% text: the weigh-in decision reflows ─────────────────
  {
    const { context, page, errors } = await openApp(browser, stateFor({
      bodyWeightLog: [{ date: '2026-11-17', weight: 86.1 }],
    }), { width: 320, height: 800 });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await openWeighIn(page);
    const layout = await page.evaluate(() => {
      const sheet = document.getElementById('bwSheet');
      const useLast = document.getElementById('bwSheetUseLast');
      const box = sheet?.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        sheetWidth: box ? box.width : 0,
        viewport: window.innerWidth,
        useLastHeight: useLast?.getBoundingClientRect().height || 0,
        last: document.getElementById('bwSheetLast')?.textContent || '',
        goal: document.getElementById('bwSheetGoal')?.textContent || '',
      };
    });
    ok(layout.overflow <= 1, `320/200% weigh-in has no horizontal overflow (${layout.overflow}px)`);
    ok(layout.sheetWidth <= layout.viewport + 1, 'the weigh-in sheet stays inside the viewport');
    ok(layout.useLastHeight >= 43.5, `Use last value stays 44px (${layout.useLastHeight.toFixed(1)}px)`);
    ok(/86\.1 kg/.test(layout.last) && /80 kg/.test(layout.goal),
      'last recorded and goal remain readable at 320/200%');
    ok(errors.length === 0, `no page errors at 320/200% (${errors.join(' | ') || 'none'})`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error(`\nc2-observation-browser-check: ${failures.length} failure(s)`);
  process.exit(1);
}
console.log('\nc2-observation-browser-check: PASS — blank starts, explicit observations, drafts and failure reporting.');
