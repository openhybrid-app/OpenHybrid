// =============================================================================
// 0.40.1 — historical volume recovery browser check (synthetic data only).
// Drives Settings → Data & privacy → Check workout volume: preview, explicit
// ambiguous-convention confirmation, apply, backup, save, rollback and
// unchanged PR/logged fields.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, resolveChromium, pinClock } from './browser-runtime.mjs';
import { buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS, SYNTHETIC_STORAGE_KEY, SYNTHETIC_TIMEZONE } from './lib/synthetic-athlete.mjs';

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
    if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, 'index.html')) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;

const BAD = Object.freeze({
  version: 2, loadClass: 'external-load', loadMode: 'weighted',
  laterality: 'bilateral', sideStructure: 'paired', implementsMovedPerRep: 0,
  weightEntry: 'combined', repEntry: 'standard', sideUnit: null,
  defaultShape: 'reps', optionalAddedResistance: false, supportsAssistance: false,
  bodyMassAssistance: false, e1rmPolicy: 'suppress', sideLogging: 'paired',
});
const badSet = (w, r, extra = {}) => ({ w: String(w), r: String(r), c: true, calcVersion: 2, calc: { ...BAD }, ...extra });
const BACKUP_KEY = 'openhybrid_volume_recovery_backup_v1';

function fixture(theme = 'dark') {
  const state = buildSyntheticAthleteState({ theme });
  const mon = state.weeks['4'].lifts.mon;
  mon['Dumbbell Incline Rear Fly'] = [
    badSet(5, 15, { isPR: true, prKind: 'e1rm', note: 'synthetic note' }),
    badSet(5, 15),
  ];
  mon['EZ Barbell Curl'] = [badSet(40, 10), badSet(40, 8)];
  mon['Dumbbell Lying Triceps Extension'] = [badSet(15, 10), badSet(15, 10)];
  mon['Mystery Custom Lift'] = [badSet(20, 10)];
  state.weeks['4'].liftOrder.mon.push(
    'Dumbbell Incline Rear Fly', 'EZ Barbell Curl', 'Dumbbell Lying Triceps Extension', 'Mystery Custom Lift',
  );
  // In-progress draft: must never be touched by recovery.
  state.weeks['5'].lifts.mon['Dumbbell Incline Rear Fly'] = [badSet(5, 15)];
  state.weeks['5'].sessionStatus = { mon: 'in_progress' };
  return state;
}

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

try {
  for (const [width, theme, zoom] of [[390, 'dark', false], [390, 'light', false], [320, 'dark', true]]) {
    const context = await createBrowserContext(browser, { viewport: { width, height: 844 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [SYNTHETIC_STORAGE_KEY, JSON.stringify(fixture(theme))]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && !/frame-ancestors.*ignored|net::ERR_|navigator\.vibrate/.test(message.text())) errors.push(message.text());
    });
    try {
      await page.goto(BASE, { waitUntil: 'networkidle' });
      await page.waitForSelector('#homeSettingsBtn', { state: 'visible', timeout: 30000 });
      if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await page.click('#homeSettingsBtn');
      await page.waitForSelector('#settingsOverlay.active');
      await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="data.backup"]');
      await page.waitForSelector('#settingsPageHost [data-action="open-volume-recovery"]');
      await page.click('#settingsPageHost [data-action="open-volume-recovery"]');
      await page.waitForSelector('#volumeRecoverySheet.active');
      await page.waitForSelector('#volumeRecoveryBody .volume-recovery__summary');
      const initial = await page.evaluate(() => ({
        bodyText: document.getElementById('volumeRecoveryBody')?.textContent || '',
        applyDisabled: document.getElementById('volumeRecoveryApply')?.disabled,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        selects: [...document.querySelectorAll('#volumeRecoveryBody select[data-vr-choice]')].length,
        backup: localStorage.getItem('openhybrid_volume_recovery_backup_v1'),
        modalRect: (() => { const el = document.querySelector('#volumeRecoverySheet .volume-recovery'); const r = el?.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height) } : null; })(),
      }));
      check(/Affected sets\s*7/.test(initial.bodyText.replace(/\s+/g, ' ')), `${width}/${theme}: affected-set preview is wrong (${initial.bodyText.slice(0, 220)})`);
      check(initial.bodyText.includes('Dumbbell Incline Rear Fly') && initial.bodyText.includes('EZ Barbell Curl'), `${width}/${theme}: preview does not list affected exercises`);
      check(initial.applyDisabled === true, `${width}/${theme}: Apply must stay disabled until the ambiguous convention is chosen`);
      check(initial.selects === 1, `${width}/${theme}: expected one explicit ambiguous convention selector, got ${initial.selects}`);
      check(initial.backup === null, `${width}/${theme}: preview must not write a recovery backup`);
      check(initial.overflow <= 1, `${width}/${theme}: recovery sheet causes horizontal overflow (${initial.overflow}px)`);
      check(initial.modalRect && initial.modalRect.w <= width, `${width}/${theme}: recovery modal is wider than viewport (${JSON.stringify(initial.modalRect)})`);

      await page.selectOption('#volumeRecoveryBody select[data-vr-choice]', 'pair-per-hand');
      await page.waitForFunction(() => !document.getElementById('volumeRecoveryApply')?.disabled);
      await page.click('#volumeRecoveryApply');
      await page.waitForSelector('.cmodal-overlay .cmodal');
      const confirmText = await page.locator('.cmodal').textContent();
      check(/Apply volume corrections/.test(confirmText), `${width}/${theme}: explicit confirmation was not shown`);
      await page.locator('.cmodal__btn--ok').click();
      await page.waitForFunction(() => /Corrected \d+ historical set/.test(document.getElementById('volumeRecoveryStatus')?.textContent || ''), null, { timeout: 10000 });
      const applied = await page.evaluate((key) => {
        const state = JSON.parse(localStorage.getItem(key));
        const mon = state.weeks['4'].lifts.mon;
        const backup = JSON.parse(localStorage.getItem('openhybrid_volume_recovery_backup_v1') || 'null');
        return {
          rear: mon['Dumbbell Incline Rear Fly'][0],
          ez: mon['EZ Barbell Curl'][0],
          custom: mon['Mystery Custom Lift'][0],
          draft: state.weeks['5'].lifts.mon['Dumbbell Incline Rear Fly'][0],
          backupEntries: backup?.entries?.length || 0,
          status: document.getElementById('volumeRecoveryStatus')?.textContent || '',
          applyVisible: !document.getElementById('volumeRecoveryApply')?.hidden,
        };
      }, SYNTHETIC_STORAGE_KEY);
      check(applied.rear?.w === '5' && applied.rear?.r === '15' && applied.rear?.note === 'synthetic note', `${width}/${theme}: logged fields/note not preserved`);
      check(applied.rear?.isPR === true && applied.rear?.prKind === 'e1rm', `${width}/${theme}: PR markers changed`);
      check(applied.rear?.calc?.implementsMovedPerRep === 2 && applied.rear?.calc?.e1rmPolicy === 'suppress', `${width}/${theme}: dumbbell convention/e1RM policy repair wrong`);
      check(applied.ez?.calc?.implementsMovedPerRep === 1 && applied.ez?.calc?.weightEntry === 'combined', `${width}/${theme}: EZ combined repair wrong`);
      check(applied.custom?.calc?.implementsMovedPerRep === 2, `${width}/${theme}: confirmed custom convention not applied`);
      check(applied.draft?.calc?.implementsMovedPerRep === 0, `${width}/${theme}: in-progress active draft was modified`);
      check(applied.backupEntries === 7, `${width}/${theme}: rollback backup entries ${applied.backupEntries} != 7`);
      check(/Corrected 7 historical sets/.test(applied.status), `${width}/${theme}: success status missing (${applied.status})`);
      check(applied.applyVisible === false, `${width}/${theme}: Apply stayed visible after recovery`);

      await page.click('#volumeRecoveryBackupRow [data-vr-rollback]');
      await page.waitForSelector('.cmodal-overlay .cmodal');
      await page.locator('.cmodal__btn--ok').click();
      await page.waitForFunction(() => /Restored 7 historical snapshots/.test(document.getElementById('volumeRecoveryStatus')?.textContent || ''), null, { timeout: 10000 });
      const rolledBack = await page.evaluate((key) => {
        const state = JSON.parse(localStorage.getItem(key));
        const mon = state.weeks['4'].lifts.mon;
        return {
          rear: mon['Dumbbell Incline Rear Fly'][0],
          ez: mon['EZ Barbell Curl'][0],
          custom: mon['Mystery Custom Lift'][0],
          backup: localStorage.getItem('openhybrid_volume_recovery_backup_v1'),
        };
      }, SYNTHETIC_STORAGE_KEY);
      check(rolledBack.rear?.calc?.implementsMovedPerRep === 0 && rolledBack.ez?.calc?.implementsMovedPerRep === 0 && rolledBack.custom?.calc?.implementsMovedPerRep === 0,
        `${width}/${theme}: rollback did not restore the exact original snapshots`);
      check(rolledBack.backup === null, `${width}/${theme}: rollback left the backup marker behind`);
      check(errors.length === 0, `${width}/${theme}: browser errors: ${errors.join(' | ')}`);
      console.log(`volume recovery ${width}px ${theme}${zoom ? ' 200%' : ''}: ok`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  console.error('\nVolume recovery browser check failed:');
  failures.forEach((failure) => console.error(`  - ${failure}`));
  process.exit(1);
}
console.log('Volume recovery browser check passed.');
