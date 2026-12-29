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
import { applyVolumeRecovery } from '../js/workout/volume-recovery.js';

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

function fixture(theme = 'dark', withArchived = false) {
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
  if (withArchived) {
    const activationId = state.weeks['4'].activationId;
    const programId = state.weeks['4'].programId;
    state.weeks[`arch:${activationId}:9`] = {
      activationId, programId, dates: { mon: '2025-01-06' }, sessionStatus: { mon: 'finished' },
      lifts: { mon: { 'Dumbbell Incline Rear Fly': [badSet(5, 15)] } },
      liftOrder: { mon: ['Dumbbell Incline Rear Fly'] }, liftMeta: { mon: {} },
      notes: { mon: 'archived split storage recovery' }, runs: {}, runSessions: {},
    };
  }
  return state;
}
const ARCHIVED_WEEK_KEY = 'arch:act_synthetic_hybrid:9';
const BACKUP_KEY_DEFAULT = 'openhybrid_volume_recovery_backup_v1';
const TX_KEY = 'openhybrid_volume_recovery_tx_v1';
function makeBackupRaw(theme, now) {
  const state = fixture(theme, true);
  const result = applyVolumeRecovery(state, {
    activeSessionKeys: [], now,
    choices: { '4|mon|Mystery Custom Lift|0': 'pair-per-hand' },
  });
  if (!result.ok) throw new Error(`fixture backup generation failed: ${JSON.stringify(result)}`);
  return JSON.stringify(result.backup);
}
const PREVIOUS_BACKUP_RAW = makeBackupRaw('dark', '2026-12-20T00:00:00.000Z');
const STAGED_BACKUP_RAW = makeBackupRaw('dark', '2026-12-26T00:00:00.000Z');
const LEGACY_V2_BACKUP_RAW = (() => {
  const parsed = JSON.parse(PREVIOUS_BACKUP_RAW);
  const v2 = {
    version: 2, kind: parsed.kind, createdAt: parsed.createdAt, dataset: parsed.dataset,
    entries: parsed.entries.map((entry) => {
      const copy = { ...entry };
      delete copy.order;
      return copy;
    }),
  };
  return JSON.stringify(v2);
})();

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

async function openRecoverySheet(page, zoom = false) {
  await page.waitForSelector('#homeSettingsBtn, #settingsOverlay.active', { timeout: 30000 });
  if (!(await page.locator('#settingsOverlay.active').count())) {
    await page.waitForSelector('#homeSettingsBtn', { state: 'visible', timeout: 30000 });
    await page.click('#homeSettingsBtn');
    await page.waitForSelector('#settingsOverlay.active');
  }
  if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  if (!(await page.locator('#settingsPageHost [data-action="open-volume-recovery"]').count())) {
    await page.click('#settingsPageHost [data-action="open-settings-page"][data-context="data.backup"]');
  }
  await page.waitForSelector('#settingsPageHost [data-action="open-volume-recovery"]');
  await page.click('#settingsPageHost [data-action="open-volume-recovery"]');
  await page.waitForSelector('#volumeRecoverySheet.active');
  await page.waitForSelector('#volumeRecoveryBody .volume-recovery__summary, #volumeRecoveryBody .volume-recovery__empty');
}
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

try {
  for (const [width, theme, zoom] of [[390, 'dark', false], [390, 'light', false], [320, 'dark', true]]) {
    const context = await createBrowserContext(browser, { viewport: { width, height: 844 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: theme });
    await context.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(fixture(theme))]);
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

      // Backup and corrected state must survive a reload/restart before rollback.
      await page.reload({ waitUntil: 'networkidle' });
      await openRecoverySheet(page, zoom);
      const afterReload = await page.evaluate((key) => {
        const state = JSON.parse(localStorage.getItem(key));
        const mon = state.weeks['4'].lifts.mon;
        return {
          bodyText: document.getElementById('volumeRecoveryBody')?.textContent || '',
          backupRow: document.getElementById('volumeRecoveryBackupRow')?.textContent || '',
          rearCalc: mon['Dumbbell Incline Rear Fly'][0]?.calc,
          ezCalc: mon['EZ Barbell Curl'][0]?.calc,
          customCalc: mon['Mystery Custom Lift'][0]?.calc,
          backupPresent: !!localStorage.getItem('openhybrid_volume_recovery_backup_v1'),
        };
      }, SYNTHETIC_STORAGE_KEY);
      check(/No affected historical sets found/.test(afterReload.bodyText), `${width}/${theme}: corrected state did not survive reload`);
      check(/Rollback backup ready · 7 sets/.test(afterReload.backupRow), `${width}/${theme}: backlog backup not shown after reload (${afterReload.backupRow})`);
      check(afterReload.backupPresent && afterReload.rearCalc?.implementsMovedPerRep === 2 && afterReload.ezCalc?.implementsMovedPerRep === 1 && afterReload.customCalc?.implementsMovedPerRep === 2,
        `${width}/${theme}: corrected snapshots or backup missing after reload`);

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
  // Persistence/quota/save failures, crash boundaries, concurrent tab and legacy backups.
  const readHydrated = async (page) => page.evaluate(async (stateKey) => {
    const root = JSON.parse(localStorage.getItem(stateKey) || 'null');
    if (!root) return null;
    if (root.storageSplitVersion === 1 && root.storageSliceToken) {
      const split = await import('/js/state/split-storage.js');
      const loaded = await split.readSplitSnapshotState(root);
      if (loaded?.ok) return loaded.state;
    }
    return root;
  }, SYNTHETIC_STORAGE_KEY);
  const setupFailureContext = async (seedBackup, withArchived = true) => {
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: 'dark' });
    await context.addInitScript(([stateKey, backupKey, stateRaw, backupRaw]) => {
      if (!localStorage.getItem(stateKey)) localStorage.setItem(stateKey, stateRaw);
      if (!localStorage.getItem(backupKey)) localStorage.setItem(backupKey, backupRaw);
    }, [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT, JSON.stringify(fixture('dark', withArchived)), seedBackup]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && !/frame-ancestors.*ignored|net::ERR_|navigator\.vibrate|Failed to save state locally: QuotaExceededError/.test(message.text())) errors.push(message.text());
    });
    return { context, page, errors };
  };
  {
    const { context, page, errors } = await setupFailureContext(PREVIOUS_BACKUP_RAW, true);
    try {
      await page.goto(BASE, { waitUntil: 'networkidle' });
      await openRecoverySheet(page, false);
      const initial = await page.evaluate(([stateKey, backupKey]) => ({
        stateRaw: localStorage.getItem(stateKey),
        backupRaw: localStorage.getItem(backupKey),
        body: document.getElementById('volumeRecoveryBody')?.textContent || '',
        backupRow: document.getElementById('volumeRecoveryBackupRow')?.textContent || '',
      }), [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT]);
      check(/Affected sets\s*8/.test(initial.body.replace(/\s+/g, ' ')), 'failure fixture should preview 8 affected sets');
      check(/Rollback backup ready · 8 sets/.test(initial.backupRow), 'valid previous backup was not shown');
      check(initial.backupRaw === PREVIOUS_BACKUP_RAW, 'previous valid backup changed before apply');
      await page.selectOption('#volumeRecoveryBody select[data-vr-choice]', 'pair-per-hand');
      await page.waitForFunction(() => !document.getElementById('volumeRecoveryApply')?.disabled);
      await page.evaluate(() => {
        const originalSet = Storage.prototype.setItem;
        const originalRemove = Storage.prototype.removeItem;
        window.__ohFailKey = null;
        window.__ohFailRemoveKey = null;
        Storage.prototype.setItem = function setItem(failKey, value) {
          if (window.__ohFailKey && failKey === window.__ohFailKey) throw new DOMException('Quota exceeded', 'QuotaExceededError');
          return originalSet.call(this, failKey, value);
        };
        Storage.prototype.removeItem = function removeItem(failKey) {
          if (window.__ohFailRemoveKey && failKey === window.__ohFailRemoveKey) throw new DOMException('Remove denied', 'QuotaExceededError');
          return originalRemove.call(this, failKey);
        };
      });
      const applyConfirmed = async () => {
        await page.click('#volumeRecoveryApply');
        await page.waitForSelector('.cmodal-overlay .cmodal');
        await page.locator('.cmodal__btn--ok').click();
      };

      // Journal write failure (transaction staging quota): no state/backup change.
      await page.evaluate(([stateKey, backupKey, txKey]) => {
        window.__ohFailKey = txKey;
        window.__ohInitialState = localStorage.getItem(stateKey);
        window.__ohInitialBackup = localStorage.getItem(backupKey);
      }, [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT, TX_KEY]);
      await applyConfirmed();
      await page.waitForFunction(() => /Could not record the recovery transaction/.test(document.getElementById('volumeRecoveryStatus')?.textContent || ''), null, { timeout: 10000 });
      const journalFailed = await page.evaluate(([stateKey, backupKey, txKey]) => ({
        stateRaw: localStorage.getItem(stateKey),
        initial: window.__ohInitialState,
        backupRaw: localStorage.getItem(backupKey),
        initialBackup: window.__ohInitialBackup,
        journal: localStorage.getItem(txKey),
        status: document.getElementById('volumeRecoveryStatus')?.textContent || '',
      }), [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT, TX_KEY]);
      check(journalFailed.stateRaw === journalFailed.initial, 'journal quota failure changed persisted state');
      check(journalFailed.backupRaw === journalFailed.initialBackup, 'journal quota failure changed previous backup');
      check(journalFailed.journal === null, 'journal quota failure left a journal');

      // State save failure after journal prepared: original data + previous backup kept, journal cleared.
      await page.evaluate((key) => { window.__ohFailKey = key; }, SYNTHETIC_STORAGE_KEY);
      await applyConfirmed();
      await page.waitForFunction(() => /Could not save changes/.test(document.getElementById('volumeRecoveryStatus')?.textContent || ''), null, { timeout: 10000 });
      const saveFailed = await page.evaluate(([stateKey, backupKey, txKey]) => ({
        stateRaw: localStorage.getItem(stateKey),
        initial: window.__ohInitialState,
        backupRaw: localStorage.getItem(backupKey),
        initialBackup: window.__ohInitialBackup,
        journal: localStorage.getItem(txKey),
        body: document.getElementById('volumeRecoveryBody')?.textContent || '',
      }), [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT, TX_KEY]);
      check(saveFailed.stateRaw === saveFailed.initial, 'save failure changed persisted workout state');
      check(saveFailed.backupRaw === saveFailed.initialBackup, 'save failure changed previous backup');
      check(saveFailed.journal === null, 'save failure left a recovery journal');
      check(/Affected sets\s*8/.test(saveFailed.body.replace(/\s+/g, ' ')), 'save failure lost the affected preview');

      // Normal apply commits state + v3 backup and persists archived-week split slices.
      await page.evaluate(() => { window.__ohFailKey = null; });
      await applyConfirmed();
      await page.waitForFunction(() => /Corrected 8 historical sets/.test(document.getElementById('volumeRecoveryStatus')?.textContent || ''), null, { timeout: 10000 });
      const corrected = await page.evaluate(async ([stateKey, backupKey, txKey, archivedKey]) => {
        const backup = JSON.parse(localStorage.getItem(backupKey) || 'null');
        const root = JSON.parse(localStorage.getItem(stateKey));
        let hydrated = root;
        if (root?.storageSplitVersion === 1 && root?.storageSliceToken) {
          const split = await import('/js/state/split-storage.js');
          const loaded = await split.readSplitSnapshotState(root);
          if (loaded?.ok) hydrated = loaded.state;
        }
        return {
          stateRaw: localStorage.getItem(stateKey),
          backupRaw: localStorage.getItem(backupKey),
          backupVersion: backup?.version,
          backupEntries: backup?.entries?.length || 0,
          backupIntegrity: backup?.integrity,
          journal: localStorage.getItem(txKey),
          rear: hydrated.weeks['4'].lifts.mon['Dumbbell Incline Rear Fly'][0]?.calc?.implementsMovedPerRep,
          archivedInRoot: Object.keys(root.weeks || {}).some((key) => key.startsWith('arch:')),
          splitMarker: root.storageSplitVersion,
          archivedRear: hydrated.weeks?.[archivedKey]?.lifts?.mon?.['Dumbbell Incline Rear Fly']?.[0]?.calc?.implementsMovedPerRep,
        };
      }, [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT, TX_KEY, ARCHIVED_WEEK_KEY]);
      check(corrected.rear === 2 && corrected.backupVersion === 3 && corrected.backupEntries === 8 && /^[0-9a-f]{16}$/.test(corrected.backupIntegrity || ''),
        'normal apply did not commit corrected state and v3 backup');
      check(corrected.journal === null, 'normal apply left a recovery journal');
      check(corrected.splitMarker === 1 && corrected.archivedInRoot === false && corrected.archivedRear === 2,
        'archived-week recovery did not persist through split-storage slices');

      // Rollback state-save failure: corrected state + backup remain, journal cleared.
      await page.evaluate((key) => { window.__ohFailKey = key; }, SYNTHETIC_STORAGE_KEY);
      await page.click('#volumeRecoveryBackupRow [data-vr-rollback]');
      await page.waitForSelector('.cmodal-overlay .cmodal');
      await page.locator('.cmodal__btn--ok').click();
      await page.waitForFunction(() => /Could not save the rollback/.test(document.getElementById('volumeRecoveryStatus')?.textContent || ''), null, { timeout: 10000 });
      const rollbackFailed = await page.evaluate(([stateKey, backupKey, txKey]) => ({
        stateRaw: localStorage.getItem(stateKey),
        backupRaw: localStorage.getItem(backupKey),
        journal: localStorage.getItem(txKey),
        body: document.getElementById('volumeRecoveryBody')?.textContent || '',
      }), [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT, TX_KEY]);
      check(rollbackFailed.stateRaw === corrected.stateRaw, 'rollback save failure changed persisted corrected state');
      check(rollbackFailed.backupRaw === corrected.backupRaw, 'rollback save failure changed backup');
      check(rollbackFailed.journal === null, 'rollback save failure left a recovery journal');
      check(/No affected historical sets found/.test(rollbackFailed.body), 'rollback save failure did not restore corrected in-memory state');

      // Rollback commit backup-removal failure: state persisted old, journal+backup remain;
      // reload reconciles the committed rollback and clears both.
      await page.evaluate(([stateKey, backupKey]) => {
        window.__ohFailKey = null;
        window.__ohFailRemoveKey = backupKey;
        window.__ohCorrectedBackup = localStorage.getItem(backupKey);
      }, [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT]);
      await page.click('#volumeRecoveryBackupRow [data-vr-rollback]');
      await page.waitForSelector('.cmodal-overlay .cmodal');
      await page.locator('.cmodal__btn--ok').click();
      await page.waitForFunction(() => /could not be finalized|Reload to reconcile/.test(document.getElementById('volumeRecoveryStatus')?.textContent || ''), null, { timeout: 10000 });
      const removeFailed = await page.evaluate(([stateKey, backupKey, txKey]) => ({
        backupRaw: localStorage.getItem(backupKey),
        correctedBackup: window.__ohCorrectedBackup,
        journal: localStorage.getItem(txKey),
        status: document.getElementById('volumeRecoveryStatus')?.textContent || '',
      }), [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT, TX_KEY]);
      check(removeFailed.backupRaw === removeFailed.correctedBackup, 'rollback remove failure lost backup');
      check(removeFailed.journal !== null, 'rollback remove failure did not preserve recovery journal');
      check(!/Restored/.test(removeFailed.status), 'rollback remove failure reported success');

      await page.reload({ waitUntil: 'networkidle' });
      await openRecoverySheet(page, false);
      const afterRollbackReconcile = await page.evaluate(([backupKey, txKey]) => ({
        backup: localStorage.getItem(backupKey),
        journal: localStorage.getItem(txKey),
      }), [BACKUP_KEY_DEFAULT, TX_KEY]);
      const rollbackState = await readHydrated(page);
      check(afterRollbackReconcile.backup === null && afterRollbackReconcile.journal === null, 'reload did not reconcile interrupted rollback transaction');
      check(rollbackState.weeks['4'].lifts.mon['Dumbbell Incline Rear Fly'][0]?.calc?.implementsMovedPerRep === 0, 'interrupted rollback did not restore original row');

      // Pending apply journal from a crashed tab (before state save): reload aborts and preserves backup.
      await page.evaluate(async ([stateKey, backupKey, txKey, previousRaw]) => {
        const { applyVolumeRecovery: apply } = await import('/js/workout/volume-recovery.js');
        const { createVolumeRecoveryApplyJournal } = await import('/js/workout/volume-recovery-transaction.js');
        const root = JSON.parse(localStorage.getItem(stateKey));
        let original = root;
        if (root.storageSplitVersion === 1 && root.storageSliceToken) {
          const split = await import('/js/state/split-storage.js');
          const loaded = await split.readSplitSnapshotState(root);
          if (loaded?.ok) original = loaded.state;
        }
        const clone = JSON.parse(JSON.stringify(original));
        const result = apply(clone, {
          activeSessionKeys: [], now: '2026-12-26T00:00:00.000Z',
          choices: { '4|mon|Mystery Custom Lift|0': 'pair-per-hand' },
        });
        if (!result.ok) throw new Error('clone apply failed ' + JSON.stringify(result));
        const journal = createVolumeRecoveryApplyJournal({
          backup: result.backup, baseCommittedRaw: previousRaw, txId: 'crashed_apply_before',
          ownerTabId: 'crashed_other_tab', now: Date.now() - 120000, leaseMs: 1000,
        });
        if (!journal.ok) throw new Error('journal build failed ' + JSON.stringify(journal));
        localStorage.setItem(backupKey, previousRaw);
        localStorage.setItem(txKey, journal.raw);
      }, [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT, TX_KEY, PREVIOUS_BACKUP_RAW]);
      await page.reload({ waitUntil: 'networkidle' });
      await openRecoverySheet(page, false);
      const afterPendingApplyAbort = await page.evaluate(([backupKey, txKey]) => ({
        backup: localStorage.getItem(backupKey), journal: localStorage.getItem(txKey),
      }), [BACKUP_KEY_DEFAULT, TX_KEY]);
      const abortState = await readHydrated(page);
      check(afterPendingApplyAbort.journal === null, 'reload did not reconcile pending apply journal');
      check(afterPendingApplyAbort.backup === PREVIOUS_BACKUP_RAW, 'pending apply abort did not preserve previous backup');
      check(abortState.weeks['4'].lifts.mon['Dumbbell Incline Rear Fly'][0]?.calc?.implementsMovedPerRep === 0, 'pending apply abort changed state');

      // Pending apply journal with state already committed: reload finishes backup promotion.
      await page.evaluate(async ([stateKey, backupKey, txKey, previousRaw]) => {
        const { createVolumeRecoveryApplyJournal } = await import('/js/workout/volume-recovery-transaction.js');
        const { applyVolumeRecovery: apply } = await import('/js/workout/volume-recovery.js');
        const root = JSON.parse(localStorage.getItem(stateKey));
        let current = root;
        if (root.storageSplitVersion === 1 && root.storageSliceToken) {
          const split = await import('/js/state/split-storage.js');
          const loaded = await split.readSplitSnapshotState(root);
          if (loaded?.ok) current = loaded.state;
        }
        const clone = JSON.parse(JSON.stringify(current));
        const result = apply(clone, {
          activeSessionKeys: [], now: '2026-12-26T00:00:00.000Z',
          choices: { '4|mon|Mystery Custom Lift|0': 'pair-per-hand' },
        });
        if (!result.ok) throw new Error('staged clone apply failed ' + JSON.stringify(result));
        const journal = createVolumeRecoveryApplyJournal({
          backup: result.backup, baseCommittedRaw: previousRaw, txId: 'crashed_apply_after',
          ownerTabId: 'crashed_other_tab', now: Date.now() - 120000, leaseMs: 1000,
        });
        if (!journal.ok) throw new Error('journal build failed');
        localStorage.setItem(stateKey, JSON.stringify(clone));
        localStorage.setItem(backupKey, previousRaw);
        localStorage.setItem(txKey, journal.raw);
        sessionStorage.setItem('oh_expected_staged_backup', JSON.stringify(result.backup));
      }, [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT, TX_KEY, PREVIOUS_BACKUP_RAW]);
      await page.reload({ waitUntil: 'networkidle' });
      const afterPendingApplyCommit = await page.evaluate(([backupKey, txKey]) => ({
        backup: localStorage.getItem(backupKey), journal: localStorage.getItem(txKey),
        expected: sessionStorage.getItem('oh_expected_staged_backup'),
      }), [BACKUP_KEY_DEFAULT, TX_KEY]);
      const committedState = await readHydrated(page);
      check(afterPendingApplyCommit.journal === null, 'reload did not finish pending apply journal');
      check(afterPendingApplyCommit.backup === afterPendingApplyCommit.expected, 'reload did not promote staged backup on committed state');
      check(committedState.weeks['4'].lifts.mon['Dumbbell Incline Rear Fly'][0]?.calc?.implementsMovedPerRep === 2, 'committed pending apply state was not retained');

      // Pending rollback journal with state already restored: reload clears committed backup.
      await page.evaluate(async ([stateKey, backupKey, txKey]) => {
        const { createVolumeRecoveryRollbackJournal, classifyVolumeRecoveryBackupLayout } = await import('/js/workout/volume-recovery-transaction.js');
        const { rollbackVolumeRecovery } = await import('/js/workout/volume-recovery.js');
        const backupRaw = localStorage.getItem(backupKey);
        const backup = JSON.parse(backupRaw);
        const root = JSON.parse(localStorage.getItem(stateKey));
        let state = root;
        if (root.storageSplitVersion === 1 && root.storageSliceToken) {
          const split = await import('/js/state/split-storage.js');
          const loaded = await split.readSplitSnapshotState(root);
          if (loaded?.ok) state = loaded.state;
        }
        const start = classifyVolumeRecoveryBackupLayout(state, backup);
        if (!start.ok) throw new Error('rollback start layout conflict ' + JSON.stringify(start.conflicts));
        const result = rollbackVolumeRecovery(state, backup);
        if (!result.ok) throw new Error('rollback fixture failed ' + JSON.stringify(result));
        const journal = createVolumeRecoveryRollbackJournal({
          backup, baseCommittedRaw: backupRaw, startLayout: start.layout, txId: 'crashed_rollback_after',
          ownerTabId: 'crashed_other_tab', now: Date.now() - 120000, leaseMs: 1000,
        });
        if (!journal.ok) throw new Error('rollback journal build failed ' + JSON.stringify(journal));
        localStorage.setItem(stateKey, JSON.stringify(state));
        localStorage.setItem(backupKey, backupRaw);
        localStorage.setItem(txKey, journal.raw);
      }, [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT, TX_KEY]);
      await page.reload({ waitUntil: 'networkidle' });
      // Reload reconcilers run during async boot; wait for the pending journal
      // to clear (bounded) before reading the authoritative post-reload state.
      await page.waitForFunction(([backupKey, txKey]) => (
        localStorage.getItem(backupKey) === null && localStorage.getItem(txKey) === null
      ), [BACKUP_KEY_DEFAULT, TX_KEY], { timeout: 10000 }).catch(() => {});
      const afterPendingRollback = await page.evaluate(([backupKey, txKey]) => ({
        backup: localStorage.getItem(backupKey), journal: localStorage.getItem(txKey),
      }), [BACKUP_KEY_DEFAULT, TX_KEY]);
      const rolledState = await readHydrated(page);
      check(afterPendingRollback.backup === null && afterPendingRollback.journal === null, 'reload did not reconcile pending rollback journal');
      check(rolledState.weeks['4'].lifts.mon['Dumbbell Incline Rear Fly'][0]?.calc?.implementsMovedPerRep === 0, 'pending rollback state was not restored');

      // Concurrent tab transaction: active foreign journal blocks Apply without being overwritten.
      await page.reload({ waitUntil: 'networkidle' });
      await openRecoverySheet(page, false);
      await page.selectOption('#volumeRecoveryBody select[data-vr-choice]', 'pair-per-hand');
      await page.waitForFunction(() => !document.getElementById('volumeRecoveryApply')?.disabled);
      await page.evaluate(async ([stateKey, backupKey, txKey, stagedRaw]) => {
        const { createVolumeRecoveryApplyJournal } = await import('/js/workout/volume-recovery-transaction.js');
        const backup = JSON.parse(stagedRaw);
        const journal = createVolumeRecoveryApplyJournal({
          backup, baseCommittedRaw: null, txId: 'other_tab_active',
          ownerTabId: 'other_active_tab', now: Date.now(), leaseMs: 60000,
        });
        if (!journal.ok) throw new Error('other tab journal failed');
        window.__ohOtherJournal = journal.raw;
        window.__ohStateBeforeOther = localStorage.getItem(stateKey);
        localStorage.setItem(backupKey, '');
        localStorage.removeItem(backupKey);
        localStorage.setItem(txKey, journal.raw);
      }, [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT, TX_KEY, STAGED_BACKUP_RAW]);
      await page.click('#volumeRecoveryApply');
      await page.waitForFunction(() => /Another tab has a recovery transaction in progress/.test(document.getElementById('volumeRecoveryStatus')?.textContent || ''), null, { timeout: 10000 });
      const concurrent = await page.evaluate(([stateKey, backupKey, txKey]) => ({
        stateRaw: localStorage.getItem(stateKey),
        stateBefore: window.__ohStateBeforeOther,
        backup: localStorage.getItem(backupKey),
        journal: localStorage.getItem(txKey),
        otherJournal: window.__ohOtherJournal,
        status: document.getElementById('volumeRecoveryStatus')?.textContent || '',
      }), [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT, TX_KEY]);
      check(concurrent.stateRaw === concurrent.stateBefore, 'concurrent tab journal changed persisted workout state');
      check(concurrent.backup === null, 'concurrent tab journal changed backup slot');
      check(concurrent.journal === concurrent.otherJournal, 'concurrent apply overwrote another tab journal');
      check(errors.length === 0, `persistence/failure scenario browser errors: ${errors.join(' | ')}`);
      console.log('volume recovery persistence, split-storage, failure and crash-reconcile paths: ok');
    } finally {
      await context.close();
    }
  }
  // Real two-tab Chromium coverage: stale in-memory state cannot abort/commit/repair
  // a pending transaction after lease expiry; authoritative persisted state wins.
  {
    const context = await createBrowserContext(browser, { viewport: { width: 390, height: 844 }, timezoneId: SYNTHETIC_TIMEZONE, colorScheme: 'dark' });
    await context.addInitScript(([stateKey, stateRaw]) => {
      if (!localStorage.getItem(stateKey)) localStorage.setItem(stateKey, stateRaw);
    }, [SYNTHETIC_STORAGE_KEY, JSON.stringify(fixture('dark', true))]);
    await context.addInitScript(pinClock, SYNTHETIC_CLOCK_MS);
    const tabA = await context.newPage();
    const tabB = await context.newPage();
    const errors = [];
    for (const [label, tab] of [['tabA', tabA], ['tabB', tabB]]) {
      tab.on('pageerror', (error) => errors.push(`${label}:${error.message}`));
      tab.on('console', (message) => {
        if (message.type() === 'error' && !/frame-ancestors.*ignored|net::ERR_|navigator\.vibrate/.test(message.text())) errors.push(`${label}:${message.text()}`);
      });
    }
    const closeSheet = async (page) => {
      if (await page.locator('#volumeRecoverySheet.active').count()) {
        await page.click('#volumeRecoverySheet [data-vr-close]');
        await page.waitForFunction(() => !document.getElementById('volumeRecoverySheet')?.classList.contains('active'));
      }
    };
    try {
      await tabA.goto(BASE, { waitUntil: 'networkidle' });
      await tabB.goto(BASE, { waitUntil: 'networkidle' });
      await tabA.waitForSelector('#homeSettingsBtn', { state: 'visible' });
      await tabB.waitForSelector('#homeSettingsBtn', { state: 'visible' });

      // --- Apply: tab A stages + persists corrected state + journal, then stops
      // before backup finalisation; tab B keeps stale original in-memory state.
      const stagedApply = await tabA.evaluate(async ([stateKey, backupKey, txKey]) => {
        const volume = await import('/js/workout/volume-recovery.js');
        const tx = await import('/js/workout/volume-recovery-transaction.js');
        const auth = await tx.readAuthoritativeVolumeRecoveryState({ storage: localStorage });
        if (!auth.ok) throw new Error('authoritative state unavailable');
        const clone = JSON.parse(JSON.stringify(auth.state));
        const result = volume.applyVolumeRecovery(clone, {
          activeSessionKeys: [], now: '2026-12-26T00:00:00.000Z',
          choices: { '4|mon|Mystery Custom Lift|0': 'pair-per-hand' },
        });
        if (!result.ok) throw new Error('apply fixture failed ' + JSON.stringify(result));
        const journal = tx.createVolumeRecoveryApplyJournal({
          backup: result.backup, baseCommittedRaw: null, txId: 'two_tab_apply',
          ownerTabId: tx.currentRecoveryTabId(), now: Date.now(), leaseMs: 1500,
        });
        if (!journal.ok) throw new Error('journal build failed ' + JSON.stringify(journal));
        const written = tx.writeVolumeRecoveryJournal(journal.journal, localStorage);
        if (!written.ok) throw new Error('journal write failed ' + JSON.stringify(written));
        localStorage.setItem(stateKey, JSON.stringify(clone));
        localStorage.removeItem(backupKey);
        localStorage.setItem(txKey, written.raw);
        return { journalRaw: written.raw, stagedBackupRaw: journal.journal.stagedBackupRaw };
      }, [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT, TX_KEY]);
      await tabA.close();

      await openRecoverySheet(tabB, false);
      const blockedApply = await tabB.evaluate(([backupKey, txKey]) => ({
        status: document.getElementById('volumeRecoveryStatus')?.textContent || '',
        backup: localStorage.getItem(backupKey), journal: localStorage.getItem(txKey),
      }), [BACKUP_KEY_DEFAULT, TX_KEY]);
      check(/Another tab has a recovery transaction in progress/.test(blockedApply.status), 'stale tab B did not block before lease expiry');
      check(blockedApply.backup === null && blockedApply.journal === stagedApply.journalRaw, 'before-lease stale tab changed backup/journal');
      await closeSheet(tabB);
      await tabB.evaluate(async ([txKey, stagedRaw]) => {
        const tx = await import('/js/workout/volume-recovery-transaction.js');
        const journal = tx.createVolumeRecoveryApplyJournal({
          backup: JSON.parse(stagedRaw), baseCommittedRaw: null, txId: 'two_tab_apply_expired',
          ownerTabId: 'tab_a_crashed', now: Date.now() - 5000, leaseMs: 1000,
        });
        if (!journal.ok) throw new Error('expired apply journal failed');
        localStorage.setItem(txKey, journal.raw);
      }, [TX_KEY, stagedApply.stagedBackupRaw]);
      await openRecoverySheet(tabB, false);
      const afterApplyLease = await tabB.evaluate(async ([backupKey, txKey]) => {
        const tx = await import('/js/workout/volume-recovery-transaction.js');
        const auth = await tx.readAuthoritativeVolumeRecoveryState({ storage: localStorage });
        const rec = await tx.reconcileVolumeRecoveryTransaction(auth.state, { storage: localStorage, tabId: tx.currentRecoveryTabId(), now: Date.now() });
        return {
          status: document.getElementById('volumeRecoveryStatus')?.textContent || '',
          backup: localStorage.getItem(backupKey), journal: localStorage.getItem(txKey),
          authoritativeRear: auth.ok ? auth.state.weeks['4'].lifts.mon['Dumbbell Incline Rear Fly'][0]?.calc?.implementsMovedPerRep : null,
          rerun: { ok: rec.ok, action: rec.action },
        };
      }, [BACKUP_KEY_DEFAULT, TX_KEY]);
      check(afterApplyLease.backup === stagedApply.stagedBackupRaw, 'after-lease stale tab B did not commit authoritative staged backup');
      check(afterApplyLease.journal === null, 'after-lease stale tab B left the journal');
      check(afterApplyLease.authoritativeRear === 2, 'after-lease persisted state was not corrected');
      check(afterApplyLease.rerun.ok === true && afterApplyLease.rerun.action === 'none', 'subsequent reconcile with corrected state was not none');
      check(/Recovered a pending recovery transaction safely/.test(afterApplyLease.status), 'apply reconciliation status missing');
      const staleMemoryRear = await tabB.evaluate(async () => {
        const stateMod = await import('/js/state.js');
        return stateMod.appState.weeks['4'].lifts.mon['Dumbbell Incline Rear Fly'][0]?.calc?.implementsMovedPerRep;
      });
      check(staleMemoryRear === 0, 'tab B in-memory state was mutated by authoritative reconciliation');
      await closeSheet(tabB);
      await tabB.reload({ waitUntil: 'networkidle' });
      await tabB.waitForSelector('#homeSettingsBtn', { state: 'visible' });

      // --- Rollback: tab B loads corrected state; a second staging tab persists
      // original state + journal then terminates before backup clearing; tab B stays stale corrected.
      const tabRollback = await context.newPage();
      // This short-lived staging tab opens while another tab owns the current
      // storage generation. The app's fail-closed cross-tab guard may report
      // reloadRequired during its boot instead of adopting a racing layout;
      // that safety refusal is expected here (the tab is closed immediately
      // after staging and tabB's authoritative reconciliation is asserted).
      const expectedStagingGuard = (text) => /Critical layout generation block runtime defense: \{?\s*reloadRequired:\s*true\s*\}?/.test(String(text || ''));
      tabRollback.on('pageerror', (error) => { if (!expectedStagingGuard(error.message)) errors.push(`tabRollback:${error.message}`); });
      tabRollback.on('console', (message) => {
        if (message.type() === 'error' && !/frame-ancestors.*ignored|net::ERR_|navigator\.vibrate/.test(message.text()) && !expectedStagingGuard(message.text())) errors.push(`tabRollback:${message.text()}`);
      });
      await tabRollback.goto(BASE, { waitUntil: 'networkidle' });
      await tabRollback.waitForSelector('#homeSettingsBtn', { state: 'visible' });
      const stagedRollback = await tabRollback.evaluate(async ([stateKey, backupKey, txKey]) => {
        const volume = await import('/js/workout/volume-recovery.js');
        const tx = await import('/js/workout/volume-recovery-transaction.js');
        const backupRaw = localStorage.getItem(backupKey);
        if (!backupRaw) throw new Error('missing committed backup');
        const backup = JSON.parse(backupRaw);
        const auth = await tx.readAuthoritativeVolumeRecoveryState({ storage: localStorage });
        if (!auth.ok) throw new Error('authoritative state unavailable for rollback');
        const start = tx.classifyVolumeRecoveryBackupLayout(auth.state, backup);
        if (!start.ok) throw new Error('rollback layout failed ' + JSON.stringify(start.conflicts));
        const clone = JSON.parse(JSON.stringify(auth.state));
        const result = volume.rollbackVolumeRecovery(clone, backup);
        if (!result.ok) throw new Error('rollback fixture failed ' + JSON.stringify(result));
        const journal = tx.createVolumeRecoveryRollbackJournal({
          backup, baseCommittedRaw: backupRaw, startLayout: start.layout, txId: 'two_tab_rollback',
          ownerTabId: tx.currentRecoveryTabId(), now: Date.now(), leaseMs: 1500,
        });
        if (!journal.ok) throw new Error('rollback journal failed ' + JSON.stringify(journal));
        const written = tx.writeVolumeRecoveryJournal(journal.journal, localStorage);
        if (!written.ok) throw new Error('rollback journal write failed ' + JSON.stringify(written));
        localStorage.setItem(stateKey, JSON.stringify(clone));
        localStorage.setItem(txKey, written.raw);
        return { journalRaw: written.raw, backupRaw };
      }, [SYNTHETIC_STORAGE_KEY, BACKUP_KEY_DEFAULT, TX_KEY]);
      await tabRollback.close();

      await openRecoverySheet(tabB, false);
      const blockedRollback = await tabB.evaluate(([backupKey, txKey]) => ({
        status: document.getElementById('volumeRecoveryStatus')?.textContent || '',
        backup: localStorage.getItem(backupKey), journal: localStorage.getItem(txKey),
      }), [BACKUP_KEY_DEFAULT, TX_KEY]);
      check(/Another tab has a recovery transaction in progress/.test(blockedRollback.status), 'stale tab B did not block rollback before lease expiry');
      check(blockedRollback.backup === stagedRollback.backupRaw && blockedRollback.journal === stagedRollback.journalRaw,
        'before-lease rollback stale tab changed backup/journal');
      await closeSheet(tabB);
      await tabB.evaluate(async ([txKey, backupRaw]) => {
        const tx = await import('/js/workout/volume-recovery-transaction.js');
        const backup = JSON.parse(backupRaw);
        const startLayout = Object.fromEntries(backup.entries.map((entry) => [entry.key, 'after']));
        const journal = tx.createVolumeRecoveryRollbackJournal({
          backup, baseCommittedRaw: backupRaw, startLayout, txId: 'two_tab_rollback_expired',
          ownerTabId: 'tab_a_crashed', now: Date.now() - 5000, leaseMs: 1000,
        });
        if (!journal.ok) throw new Error('expired rollback journal failed ' + JSON.stringify(journal));
        localStorage.setItem(txKey, journal.raw);
      }, [TX_KEY, stagedRollback.backupRaw]);
      await openRecoverySheet(tabB, false);
      const afterRollbackLease = await tabB.evaluate(async ([backupKey, txKey]) => {
        const tx = await import('/js/workout/volume-recovery-transaction.js');
        const auth = await tx.readAuthoritativeVolumeRecoveryState({ storage: localStorage });
        const rec = await tx.reconcileVolumeRecoveryTransaction(auth.state, { storage: localStorage, tabId: tx.currentRecoveryTabId(), now: Date.now() });
        return {
          status: document.getElementById('volumeRecoveryStatus')?.textContent || '',
          backup: localStorage.getItem(backupKey), journal: localStorage.getItem(txKey),
          authoritativeRear: auth.ok ? auth.state.weeks['4'].lifts.mon['Dumbbell Incline Rear Fly'][0]?.calc?.implementsMovedPerRep : null,
          rerun: { ok: rec.ok, action: rec.action },
        };
      }, [BACKUP_KEY_DEFAULT, TX_KEY]);
      check(afterRollbackLease.backup === null && afterRollbackLease.journal === null, 'after-lease stale tab B did not finalize authoritative rollback');
      check(afterRollbackLease.authoritativeRear === 0, 'after-lease persisted state was not rolled back');
      check(afterRollbackLease.rerun.ok === true && afterRollbackLease.rerun.action === 'none', 'subsequent rollback reconcile was not none');
      check(/Recovered a pending recovery transaction safely/.test(afterRollbackLease.status), 'rollback reconciliation status missing');
      check(errors.length === 0, `two-tab recovery scenario browser errors: ${errors.join(' | ')}`);
      console.log('volume recovery two-tab stale-memory authoritative reconciliation (apply+rollback): ok');
    } finally {
      await context.close();
    }
  }
  // Legacy v2 committed backup is preserved, blocks apply, and can only be
  // discarded explicitly.
  {
    const sentinel = LEGACY_V2_BACKUP_RAW;
    const { context, page, errors } = await setupFailureContext(sentinel, false);
    try {
      await page.goto(BASE, { waitUntil: 'networkidle' });
      await openRecoverySheet(page, false);
      const legacy = await page.evaluate(([backupKey]) => ({
        raw: localStorage.getItem(backupKey),
        backupRow: document.getElementById('volumeRecoveryBackupRow')?.textContent || '',
        disabled: document.getElementById('volumeRecoveryApply')?.disabled,
        hasDownload: !!document.querySelector('#volumeRecoveryBackupRow [data-vr-download-backup]'),
        hasDiscard: !!document.querySelector('#volumeRecoveryBackupRow [data-vr-discard-backup]'),
      }), [BACKUP_KEY_DEFAULT]);
      check(legacy.raw === sentinel, 'legacy backup bytes were modified');
      check(/preserved but cannot be restored/.test(legacy.backupRow), 'legacy backup warning not shown');
      check(/older format v2/.test(legacy.backupRow), 'legacy backup version warning missing');
      check(legacy.disabled === true, 'apply was enabled while incompatible backup existed');
      check(legacy.hasDownload && legacy.hasDiscard, 'legacy backup download/discard controls missing');
      await page.click('#volumeRecoveryBackupRow [data-vr-discard-backup]');
      await page.waitForSelector('.cmodal-overlay .cmodal');
      await page.locator('.cmodal__btn--ok').click();
      await page.waitForFunction(() => /Old incompatible recovery backup discarded/.test(document.getElementById('volumeRecoveryStatus')?.textContent || ''), null, { timeout: 10000 });
      const discarded = await page.evaluate((backupKey) => ({
        raw: localStorage.getItem(backupKey),
        backupRow: document.getElementById('volumeRecoveryBackupRow')?.textContent || '',
      }), BACKUP_KEY_DEFAULT);
      check(discarded.raw === null, 'explicit discard did not remove old backup');
      check(/No recovery backup is stored/.test(discarded.backupRow), 'backup row did not refresh after explicit discard');
      await page.selectOption('#volumeRecoveryBody select[data-vr-choice]', 'pair-per-hand');
      await page.waitForFunction(() => !document.getElementById('volumeRecoveryApply')?.disabled);
      check(errors.length === 0, `legacy backup scenario browser errors: ${errors.join(' | ')}`);
      console.log('volume recovery legacy/invalid backup preservation and explicit discard: ok');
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
