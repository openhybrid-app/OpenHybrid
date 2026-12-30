// @ts-check
// =============================================================================
// ONBOARDING 2.0 + WELCOME RESTORE — real-browser continuity acceptance
//
// Covers: Studio onboarding multi-interest mapping, quick start, back/restart
// draft persistence, mandatory Sex retained, 320px/200% reflow, welcome backup
// preview (full restore vs merge, active plan/week/next session/custom plans,
// photos/reconnections), complete portable restore, interrupted-workout resume,
// no-active-plan honesty, long-break week preservation and history-only merge.
// All data is the deterministic synthetic fixture; no real profile is touched.
// =============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrowserContext, pinClock, resolveChromium } from './browser-runtime.mjs';
import {
  FIXTURE_ACTIVATION_ID, FIXTURE_PROGRAM_ID, fixtureBackupEnvelope, fixtureMidProgramState,
} from './lib/restore-continuity-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await resolveChromium();
if (!runtime) process.exit(process.argv.includes('--required') ? 1 : 0);
const { chromium, executablePath } = runtime;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
};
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
const base = `http://127.0.0.1:${server.address().port}`;
const STORAGE_KEY = 'hybrid_engine_v2_state';
const DRAFT_KEY = 'openhybrid_onboarding_draft_v1';
const CLOCK = Date.parse('2026-11-16T09:00:00+11:00');

const browser = await chromium.launch({ headless: true, executablePath });
const failures = [];
const ok = (condition, label) => {
  if (condition) console.log(`  ok · ${label}`);
  else { failures.push(label); console.error(`FAIL: ${label}`); }
};

async function freshPage({ width = 390, height = 844, theme = 'dark', seeded = null, hash = '' } = {}) {
  const context = await createBrowserContext(browser, {
    viewport: { width, height }, colorScheme: theme, timezoneId: 'Australia/Sydney', reducedMotion: 'reduce',
  });
  if (seeded) {
    await context.addInitScript(([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    }, [STORAGE_KEY, JSON.stringify(seeded)]);
  }
  await context.addInitScript(pinClock, CLOCK);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${base}/${hash}`, { waitUntil: 'networkidle' });
  return { context, page, errors };
}

async function readStored(page) {
  return page.evaluate(async (key) => {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed?.storageSplitVersion === 1 && parsed?.storageSliceToken) {
      const { readSplitSnapshotState } = await import('/js/state/split-storage.js');
      const loaded = await readSplitSnapshotState(parsed);
      if (loaded?.ok) return loaded.state;
    }
    return parsed;
  }, STORAGE_KEY);
}

function backupFile(envelope, name = 'continuity-fixture.json') {
  return { name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(envelope)) };
}

async function uploadWelcomeBackup(page, envelope) {
  await page.locator('#onboardingImportFile').setInputFiles(backupFile(envelope));
  await page.waitForSelector('#importSheet.active', { timeout: 15000 });
}

async function completeWelcomeRestore(page) {
  await page.click('#importSheetPrimary');
  await page.waitForSelector('#importResultSummary', { timeout: 30000 });
  const outcome = await page.locator('#importSheet').innerText();
  await page.click('#importReloadBtn');
  await page.waitForLoadState('load');
  await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 20000 });
  return outcome;
}

try {
  // ── 1. Welcome canonical mark, full Studio onboarding, multi-interest map ──
  {
    const { context, page, errors } = await freshPage();
    await page.waitForSelector('#onboardingOverlay.active');
    const brand = await page.evaluate(() => {
      const mark = document.querySelector('#obRecoveryGateway .ob-brand-mark');
      return {
        loaded: !!mark && mark.complete && mark.naturalWidth > 0,
        src: mark?.getAttribute('src') || '',
        legacyBolt: !!document.querySelector('#onboardingOverlay [data-icon="bolt"]'),
        emoji: /[🎯☀️🔔🎉]/.test(document.getElementById('onboardingOverlay')?.innerText || ''),
      };
    });
    ok(brand.loaded && brand.src.includes('icon-512.png'), 'welcome renders the canonical H brand mark');
    ok(!brand.legacyBolt && !brand.emoji, 'welcome has no legacy bolt icon or emoji chrome');
    ok(await page.locator('[data-action="ob-import-backup"]').isVisible(), 'welcome offers backup restore before setup');

    await page.click('[data-action="ob-start-new"]');
    await page.fill('#obName', 'Journey Athlete');
    ok(await page.locator('[data-action="ob-sex"][data-sex="male"]').getAttribute('aria-pressed') === 'false'
      && await page.locator('[data-action="ob-sex"][data-sex="female"]').getAttribute('aria-pressed') === 'false',
      'profile Sex has no preselected default');
    await page.click('[data-action="ob-sex"][data-sex="female"]');
    await page.click('#ob-step-1 [data-action="ob-next"]');
    await page.waitForSelector('#ob-step-2.ob-step-active');
    await page.click('[data-action="ob-interest"][data-interest="strength"]');
    await page.click('[data-action="ob-interest"][data-interest="running"]');
    ok(/Hybrid/.test(await page.locator('#obFocusSummary').innerText()), 'selecting both interests maps to the Hybrid goal');
    await page.click('#ob-step-2 [data-action="ob-next"]');
    await page.waitForSelector('#ob-step-3.ob-step-active');
    await page.click('[data-action="ob-level"][data-level="advanced"]');
    await page.click('[data-action="ob-frequency"][data-freq="high"]');
    await page.click('[data-action="ob-session"][data-minutes="60"]');
    await page.click('[data-action="ob-equipment"][data-tier="home"]');
    await page.click('[data-action="ob-body-goal"][data-body-goal="bulk"]');
    await page.click('[data-action="ob-recovery"][data-recovery="fresh"]');
    await page.click('#ob-step-3 [data-action="ob-next"]');
    await page.waitForSelector('#ob-step-4.ob-step-active');
    await page.waitForSelector('#obProgramList .ob-prog-card');
    const disclosures = await page.locator('#obProgramList .ob-prog-difficulty').allTextContents();
    ok(disclosures.some((text) => /Beginner|Intermediate|Advanced|Open level/.test(text)),
      'recommended plan discloses difficulty level');
    const pickedProgram = await page.locator('#obProgramList .ob-prog-card').first().getAttribute('data-program');
    await page.locator('#obProgramList .ob-prog-card').first().click();
    await page.waitForSelector('#ob-step-5.ob-step-active');
    const ready = await page.locator('#obReadySummary').innerText();
    ok(/Journey Athlete/.test(ready) && /Hybrid/.test(ready) && /Advanced/.test(ready) && /Home basics/.test(ready)
      && /Build muscle/.test(ready), 'ready summary reflects the selected profile, focus, training and body goal');
    ok(/Step 5 of 5 · Ready/.test(await page.locator('#ob-step-5 [data-ob-progress]').innerText()),
      'ready step labels the five-step journey');
    await page.fill('#obBodyWeight', '80');
    await page.click('#ob-step-5 [data-action="ob-unit"][data-unit="lb"]');
    await page.click('#ob-step-5 [data-action="ob-dist-unit"][data-unit="mi"]');
    await page.click('#ob-step-5 [data-action="ob-finish"]');
    await page.waitForFunction(() => !document.getElementById('onboardingOverlay')?.classList.contains('active'));
    await page.waitForSelector('#view-home.active');
    const saved = await readStored(page);
    ok(saved.settings?.sex === 'female' && saved.settings?.onboardingComplete === true,
      'profile completes with canonical Sex and marks onboarding complete');
    ok(saved.settings?.fitnessGoal === 'hybrid' && saved.settings?.fitnessLevel === 'advanced',
      'multi-interest focus and experience persist to durable settings');
    ok(saved.settings?.weeklyFrequency === 'high' && saved.settings?.sessionMinutes === 60
      && saved.settings?.equipmentTier === 'home' && saved.settings?.weightGoal === 'bulk',
      'weekly frequency, session length, equipment tier and body goal persist');
    ok(saved.settings?.weightUnit === 'lbs' && saved.settings?.distanceUnit === 'mi',
      'display units persist');
    ok(Math.abs(Number(saved.settings?.defaultBodyWeight) - 36.2874) < 0.01
      && (saved.bodyWeightLog || []).length === 1, 'body weight is stored once in canonical kilograms');
    ok(saved.activeProgramId === pickedProgram && !!saved.activeActivationId,
      'picked starter programme becomes the active activation');
    ok((saved.weeks?.['1']?.activationId === saved.activeActivationId), 'week scaffold belongs to the new active programme');
    ok(await page.evaluate((key) => localStorage.getItem(key) === null, DRAFT_KEY), 'finishing clears the onboarding draft');
    ok(await page.locator('#homeFirstRun').isHidden(), 'a today weigh-in replaces the empty first-run card honestly');
    ok(errors.length === 0, `full onboarding journey had no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 2. Quick start uses balanced defaults after required Sex ──────────────
  {
    const { context, page, errors } = await freshPage();
    await page.waitForSelector('#onboardingOverlay.active');
    await page.click('[data-action="ob-start-new"]');
    await page.fill('#obName', 'Quick Athlete');
    await page.click('[data-action="ob-sex"][data-sex="male"]');
    await page.click('[data-action="ob-quick-start"]');
    await page.waitForFunction(() => !document.getElementById('onboardingOverlay')?.classList.contains('active'));
    await page.waitForSelector('#view-home.active');
    const saved = await readStored(page);
    ok(saved.settings?.name === 'Quick Athlete' && saved.settings?.sex === 'male' && saved.settings?.onboardingComplete === true,
      'quick start preserves the required profile and completes onboarding');
    ok(saved.settings?.fitnessGoal === 'hybrid' && saved.settings?.fitnessLevel === 'intermediate'
      && saved.settings?.equipmentTier === 'gym' && saved.settings?.weeklyFrequency === 'some'
      && saved.settings?.sessionMinutes === 45 && saved.settings?.weightGoal === 'maintain',
      'quick start writes the explicit balanced defaults');
    ok(saved.activeProgramId === 'hybrid_engine' && (saved.bodyWeightLog || []).length === 0,
      'quick start activates the balanced starter plan without inventing a weigh-in');
    const quickHome = await page.evaluate(() => ({
      next: !!document.querySelector('.dsh-home'),
      text: document.getElementById('view-home')?.innerText || '',
      classicFirstRun: !!document.querySelector('#homeFirstRun') && !document.querySelector('#homeFirstRun').hidden,
    }));
    ok(quickHome.classicFirstRun || (quickHome.next && /Start training|Choose a plan|Today[’']s workout/i.test(quickHome.text)),
      `quick-start Home shows the honest start-here empty state (${quickHome.next ? 'new dashboard' : 'classic'})`);
    ok(await page.evaluate((key) => localStorage.getItem(key) === null, DRAFT_KEY), 'quick start clears the draft');
    ok(errors.length === 0, `quick start had no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 3. Interruption/reload restores the exact step and answers ────────────
  {
    const { context, page, errors } = await freshPage();
    await page.waitForSelector('#onboardingOverlay.active');
    await page.click('[data-action="ob-start-new"]');
    await page.fill('#obName', 'Restart Athlete');
    await page.click('[data-action="ob-sex"][data-sex="male"]');
    await page.click('#ob-step-1 [data-action="ob-next"]');
    await page.waitForSelector('#ob-step-2.ob-step-active');
    await page.click('[data-action="ob-interest"][data-interest="running"]');
    await page.click('#ob-step-2 [data-action="ob-next"]');
    await page.waitForSelector('#ob-step-3.ob-step-active');
    await page.click('[data-action="ob-level"][data-level="beginner"]');
    await page.click('[data-action="ob-frequency"][data-freq="low"]');
    await page.click('[data-action="ob-equipment"][data-tier="home"]');
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#onboardingOverlay.active');
    await page.waitForSelector('#ob-step-3.ob-step-active');
    const resumed = await page.evaluate(() => ({
      name: /** @type {HTMLInputElement} */ (document.getElementById('obName'))?.value,
      sex: document.querySelector('[data-action="ob-sex"][data-sex="male"]')?.getAttribute('aria-pressed'),
      running: document.querySelector('[data-action="ob-interest"][data-interest="running"]')?.getAttribute('aria-pressed'),
      strength: document.querySelector('[data-action="ob-interest"][data-interest="strength"]')?.getAttribute('aria-pressed'),
      level: document.querySelector('[data-action="ob-level"][data-level="beginner"]')?.getAttribute('aria-pressed'),
      frequency: document.querySelector('[data-action="ob-frequency"][data-freq="low"]')?.getAttribute('aria-pressed'),
      equipment: document.querySelector('[data-action="ob-equipment"][data-tier="home"]')?.getAttribute('aria-pressed'),
    }));
    ok(resumed.name === 'Restart Athlete' && resumed.sex === 'true', 'reload keeps the name and explicit Sex');
    ok(resumed.running === 'true' && resumed.strength === 'false', 'reload keeps the selected focus');
    ok(resumed.level === 'true' && resumed.frequency === 'true' && resumed.equipment === 'true',
      'reload returns to the exact training step with answers selected');
    ok(errors.length === 0, `restart had no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 4. 320px/200% layout, touch sizes and tall-step scrollability ─────────
  {
    const { context, page } = await freshPage({ width: 320, height: 720 });
    await page.waitForSelector('#onboardingOverlay.active');
    await page.addStyleTag({ content: 'html{font-size:32px!important;} *{transition:none!important;animation:none!important;}' });
    const audit = async (label) => {
      const data = await page.evaluate(() => {
        const step = document.querySelector('.ob-step.ob-step-active');
        const controls = [...step.querySelectorAll('button, input')].filter((el) => el.getClientRects().length > 0);
        const undersized = controls.map((el) => {
          const r = el.getBoundingClientRect();
          return { name: (el.textContent || el.id || el.getAttribute('aria-label') || '').trim().slice(0, 30), w: r.width, h: r.height };
        }).filter((item) => item.w < 43.5 || item.h < 43.5);
        return {
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
          undersized,
          offscreen: controls.filter((el) => {
            const r = el.getBoundingClientRect();
            return r.left < -1 || r.right > innerWidth + 1;
          }).length,
        };
      });
      ok(!data.overflow && data.offscreen === 0, `${label}: no horizontal overflow at 320px/200%`);
      ok(data.undersized.length === 0, `${label}: controls meet 44px at 320px/200% (${JSON.stringify(data.undersized)})`);
    };
    await audit('welcome');
    await page.click('[data-action="ob-start-new"]');
    await audit('profile');
    await page.fill('#obName', 'Reflow Athlete');
    await page.click('[data-action="ob-sex"][data-sex="male"]');
    await page.click('#ob-step-1 [data-action="ob-next"]');
    await page.waitForSelector('#ob-step-2.ob-step-active');
    await audit('focus');
    await page.click('[data-action="ob-interest"][data-interest="strength"]');
    await page.click('#ob-step-2 [data-action="ob-next"]');
    await page.waitForSelector('#ob-step-3.ob-step-active');
    await audit('training');
    const ctaReachable = await page.evaluate(() => {
      const step = document.getElementById('ob-step-3');
      const cta = step.querySelector('.ob-cta');
      step.scrollTop = step.scrollHeight;
      const r = cta.getBoundingClientRect();
      return { scrollable: step.scrollHeight > step.clientHeight, visible: r.top < innerHeight && r.bottom > 0 };
    });
    ok(ctaReachable.scrollable && ctaReachable.visible, 'tall training step scrolls and exposes its Continue action');
    await context.close();
  }

  // ── 5. Welcome restore preview, cancel, full restore + resume/workout ─────
  {
    const { context, page, errors } = await freshPage();
    await page.waitForSelector('#onboardingOverlay.active');
    // Failed parse leaves the profile and onboarding untouched.
    await page.locator('#onboardingImportFile').setInputFiles({
      name: 'not-a-backup.json', mimeType: 'application/json', buffer: Buffer.from('{broken json'),
    });
    await page.waitForFunction(() => /not valid JSON/i.test(document.getElementById('sysToast')?.innerText || ''));
    ok(await page.locator('#importSheet.active').count() === 0, 'invalid JSON opens no restore sheet');
    ok(await page.locator('#onboardingOverlay').evaluate((el) => el.classList.contains('active')),
      'failed restore leaves onboarding active');

    const envelope = fixtureBackupEnvelope({ schemaVersion: 18 });
    await uploadWelcomeBackup(page, envelope);
    const previewText = await page.locator('#importSheet').innerText();
    ok(/Full restore/.test(previewText) && /Restores the whole backup/.test(previewText),
      'welcome preview names full restore and its scope');
    ok(await page.locator('[data-imp-mode]').count() === 0 && await page.locator('#importConfirmInput').count() === 0,
      'welcome preview does not default to merge or ask for a replace word');
    ok(/Restore full backup/.test(await page.locator('#importSheetPrimary').innerText()),
      'welcome preview has one explicit full restore action');
    ok(/Format: JSON training backup · created 2026-11-16T08:00:00\.000Z · from openHybrid 0\.33\.2/.test(previewText),
      'preview shows creation date and backup version');
    ok(/8 logged days · 21 sets · 4 exercises/.test(previewText)
      && /2 runs · 5 weeks/.test(previewText) && /3 custom programs · 1 routine · 1 folder/.test(previewText)
      && /schema v18/.test(previewText), 'preview shows record counts and schema version');
    ok(/Active program: Fixture Mid-Program Block · Week 4 of 8/.test(previewText),
      'preview shows restored active program and current week');
    ok(/Next session: Lower Strength · Today/.test(previewText), 'preview shows the restored next session');
    ok(/2 custom programs · 1 archived · 1 routine · 1 archived week kept · 2 scheduling changes/.test(previewText),
      'preview shows custom/archived programmes, routines and saved schedule changes');
    ok(/Unfinished workout: Lower Strength \(2026-11-16\) — resume it from Home after restore/.test(previewText),
      'preview names the interrupted workout');
    ok(/Progress photos: 1 date\/note entry in the backup — image files use the separate photo ZIP/.test(previewText),
      'preview states the progress photo archive requirement');
    ok(/Device reconnections: Health Connect · Garmin Connect/.test(previewText)
      && /credentials stay device-bound/.test(previewText),
      'preview summarizes device-bound reconnections without credentials');

    // Cancel writes nothing and preserves onboarding.
    await page.click('#importSheetCancel');
    await page.waitForFunction(() => !document.getElementById('importSheet')?.classList.contains('active'));
    ok(await page.locator('#onboardingOverlay').evaluate((el) => el.classList.contains('active')),
      'cancelling restore keeps onboarding active');
    ok((await readStored(page)).settings?.onboardingComplete !== true,
      'cancelling restore writes no completed profile');

    await uploadWelcomeBackup(page, envelope);
    await page.waitForSelector('#importSheet.active');
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 30000 });
    const outcome = await page.locator('#importSheet').innerText();
    ok(/Backup restored/.test(outcome) && /Onboarding complete/.test(outcome),
      'successful welcome restore reports completion');
    ok(/Active program: Fixture Mid-Program Block · Week 4 of 8/.test(outcome)
      && /Unfinished workout: Lower Strength/.test(outcome)
      && /Device reconnections: Health Connect · Garmin Connect/.test(outcome),
      'restore outcome repeats plan, unfinished-workout and reconnection facts');
    await page.click('#importReloadBtn');
    await page.waitForLoadState('load');
    await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 20000 });
    ok(!(await page.locator('#onboardingOverlay').evaluate((el) => el.classList.contains('active'))),
      'restored Home does not replay onboarding');
    const restored = await readStored(page);
    ok(restored.settings?.onboardingComplete === true && restored.settings?.name === 'Fixture Athlete'
      && restored.settings?.sex === 'female', 'restored profile keeps identity and completes onboarding');
    ok(restored.activeProgramId === FIXTURE_PROGRAM_ID && restored.activeActivationId === FIXTURE_ACTIVATION_ID
      && restored.currentWeek === '4' && restored.weekStartedAt === '2026-10-26',
      'active program, identity, current week and start date survive restore');
    ok(Object.keys(restored.weeks || {}).sort().join(',') === '1,2,3,4,arch:fixture_old_run:1'
      && restored.weeks['1'].liftMeta.mon['Landmine Row'].replaces === 'Romanian Deadlift'
      && restored.weeks['4'].sessionStatus.mon === 'in_progress',
      'completed, partial, substituted, archived and interrupted weeks survive restore');
    ok(restored.weekSchedule?.['2026-11-09']?.thu === '2026-11-10'
      && restored.weekScheduleMeta?.['2026-11-09']?.thu?.status === 'moved'
      && restored.weekScheduleExtras?.['2026-11-09']?.[0]?.title === 'Fixture Extra Core Session',
      'rescheduled day and extra session survive restore');
    ok(restored.customPrograms?.length === 3
      && restored.customPrograms.some((program) => program.id === 'fixture_archived_block' && program.archived === true)
      && restored.routines?.[0]?.id === 'rtn_fixture_push'
      && restored.libraryFolders?.length === 1 && restored.customExercises?.length === 2,
      'all personal/archived programmes, routine, folder and custom exercises survive restore');
    ok(restored.planRevisions?.[FIXTURE_PROGRAM_ID]?.[0]?.id === 'rev_fixture_1'
      && restored.settings?.progressionStrategy === 'double'
      && restored.settings?.equipmentProfiles?.length === 2
      && restored.settings?.activeEquipmentProfileId === 'eqp_fixture_home'
      && restored.settings?.exercisePrefs?.['Back Squat']?.activeSetupId === 'exs_fixture_lowbar'
      && restored.deloadApplied === '4' && restored._deloadDismissedWeek === '3',
      'progression, equipment, setup presets, revisions and deload state survive restore');
    ok(restored.bodyWeightLog?.length === 3 && restored.bodyMeasurements?.length === 1
      && restored.wellnessLog?.length === 1 && restored.progressPhotos?.length === 0,
      'body/recovery history survives; photo bytes are not fabricated on a fresh device');
    ok(restored.healthConnect?.hrv?.[0]?.rmssd === 58
      && restored.healthConnect?.connected === false && restored.healthConnect?.lastSync === null,
      'Health Connect history restores while the device grant is not claimed');
    ok(restored.garmin?.daily?.['2026-11-14']?.steps === 8500
      && restored.garmin?.connected === false && restored.garmin?.configured === false,
      'Garmin history restores while connection/credentials stay device-bound');

    // Restored Home offers the interrupted workout; confirming enters the cockpit.
    await page.waitForSelector('.cmodal-overlay [data-cm="ok"]', { timeout: 8000 });
    const resumeTitle = await page.locator('.cmodal__title').innerText();
    ok(/Resume unfinished workout\?/i.test(resumeTitle)
      && /Lower Strength/.test(await page.locator('.cmodal__msg').innerText()),
      'restored Home offers to resume the unfinished workout');
    await page.click('.cmodal [data-cm="ok"]');
    await page.waitForSelector('#view-workout.active', { timeout: 10000 });
    const cockpit = await page.locator('#trainCockpit').isVisible().catch(() => false);
    ok(cockpit, 'confirming Resume opens the restored active workout cockpit');
    ok(errors.length === 0, `full restore had no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 6. No-active-program backup stays honest after reload ─────────────────
  {
    const { context, page, errors } = await freshPage();
    await page.waitForSelector('#onboardingOverlay.active');
    await uploadWelcomeBackup(page, fixtureBackupEnvelope({ includeActivePlan: false, unfinished: 'none' }));
    const preview = await page.locator('#importSheet').innerText();
    ok(/Active program: none \(no active program\) · no default plan will be activated/.test(preview),
      'preview says a no-active-plan backup will not activate a default plan');
    ok(/Next session: no active plan/.test(preview), 'preview does not invent a next session for a no-plan backup');
    await completeWelcomeRestore(page);
    const restored = await readStored(page);
    ok(restored.activeProgramId === '' && restored.activeActivationId === null,
      'no-active-plan backup restores without silently activating Hybrid Engine');
    ok(restored.currentWeek === '4' && restored.weeks?.['1']?.lifts?.mon?.['Back Squat']?.length === 3
      && restored.weeks?.['3']?.lifts?.tue?.['Bench Press']?.length === 4,
      'saved week and history stay intact without a plan');
    ok(restored.settings?.onboardingComplete === true && !(await page.locator('#sexGate').evaluate((el) => el.classList.contains('active'))),
      'restored no-plan profile does not replay onboarding or Sex prompt');
    await page.waitForTimeout(350);
    const homeText = await page.locator('#view-home').innerText();
    ok(/No active plan|Start training|Choose a plan/i.test(homeText)
      && !/Program unavailable/i.test(homeText), 'no-plan Home shows its honest choose-a-plan state');
    ok(errors.length === 0, `no-active-plan restore had no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 7. Long break does not advance or prompt to advance the week ──────────
  {
    const { context, page, errors } = await freshPage();
    await page.waitForSelector('#onboardingOverlay.active');
    await uploadWelcomeBackup(page, fixtureBackupEnvelope({
      unfinished: 'none', weekStartedAt: '2026-08-03', healthConnected: false,
    }));
    await completeWelcomeRestore(page);
    await page.waitForTimeout(700);
    const restored = await readStored(page);
    ok(restored.currentWeek === '4' && restored.weekStartedAt === '2026-08-03',
      'long-break restore keeps the saved week and start anchor');
    ok(!(await page.locator('#weekAdvanceModal').evaluate((el) => el.classList.contains('active'))),
      'restored Home does not interrupt with an automatic next-week prompt');
    ok(await page.evaluate(() => sessionStorage.getItem('openhybrid_restore_no_auto_advance_v1') === null),
      'one-boot week-advance suppression is consumed');
    ok(errors.length === 0, `long-break restore had no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }

  // ── 8. Settings history-only merge never replaces local active program ────
  {
    const localState = {
      schemaVersion: 23, unitBasis: 'kg', currentWeek: '2', activeProgramId: 'hybrid_engine',
      activeActivationId: 'act_local_merge', weekStartedAt: '2026-11-09',
      settings: {
        name: 'Local Merge Athlete', sex: 'male', theme: 'dark', palette: 'midnight',
        weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon', onboardingComplete: true,
        fitnessGoal: 'hybrid', fitnessLevel: 'intermediate', equipmentTier: 'gym',
      },
      activations: [{ id: 'act_local_merge', programId: 'hybrid_engine', startWeek: 1, status: 'active' }],
      weeks: {
        '2': {
          activationId: 'act_local_merge', programId: 'hybrid_engine',
          dates: { mon: '2026-11-09' }, lifts: { mon: { 'Bench Press': [{ c: true, w: '82.5', r: '5' }] } },
          liftMeta: { mon: {} }, liftOrder: { mon: ['Bench Press'] }, runSessions: {},
          notes: { mon: 'Local merge note' }, gymRpe: {}, bodyWeight: {}, gymStats: {},
          sessionStatus: { mon: 'finished' },
        },
      },
      bodyWeightLog: [{ date: '2026-11-09', weight: 81 }], bodyMeasurements: [], wellnessLog: [],
      progressPhotos: [], customPrograms: [], customExercises: [], routines: [], libraryFolders: [],
      weekSchedule: {}, weekScheduleMeta: {}, weekScheduleExtras: {}, planRevisions: {}, prGoals: {},
      programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
      fastingSession: { active: false, startTime: null, goal: 16, history: [] },
      healthConnect: { connected: false, lastSync: null, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [], stepGoal: 10000, syncFields: {}, fieldStatus: {} },
      garmin: { configured: false, connected: false, daily: {}, activities: {}, fieldStatus: {} },
    };
    const { context, page, errors } = await freshPage({ seeded: localState, hash: '#/settings/data' });
    await page.waitForSelector('#settingsImportFile', { state: 'attached' });
    await page.setInputFiles('#settingsImportFile', backupFile(fixtureBackupEnvelope({ unfinished: 'none' }), 'merge-history.json'));
    await page.waitForSelector('#importSheet.active', { timeout: 15000 });
    await page.click('#importCategories summary');
    for (const id of ['plans', 'setup', 'body', 'preferences']) {
      await page.uncheck(`input[data-imp-category="${id}"]`);
    }
    ok(/Merge 1 selected categor/i.test(await page.locator('#importSheetPrimary').innerText()),
      'merge sheet confirms a history-only scope');
    const previewText = await page.locator('#importSheet').innerText();
    ok(/never switches your active program/.test(previewText), 'merge preview states the active program is never switched');
    await page.click('#importSheetPrimary');
    await page.waitForSelector('#importResultSummary', { timeout: 30000 });
    await page.click('#importReloadBtn');
    await page.waitForLoadState('load');
    await page.waitForFunction(() => document.getElementById('view-home')?.classList.contains('active'), null, { timeout: 20000 });
    const merged = await readStored(page);
    ok(merged.activeProgramId === 'hybrid_engine' && merged.activeActivationId === 'act_local_merge'
      && merged.currentWeek === '2', 'history-only merge preserves local active program and current week');
    ok(merged.weeks['2'].lifts.mon['Bench Press'][0].w === '82.5', 'local logged workout is untouched');
    ok(Object.keys(merged.weeks).some((key) => key.startsWith('arch:merge:')),
      'foreign-run history is added as archived history');
    ok(merged.bodyWeightLog.length === 1 && merged.bodyWeightLog[0].weight === 81,
      'unselected body history stays local');
    ok(merged.settings?.name === 'Local Merge Athlete', 'unselected preferences stay local');
    ok(errors.length === 0, `history-only merge had no page errors (${errors.join('; ') || 'none'})`);
    await context.close();
  }
} catch (error) {
  failures.push(error?.stack || error?.message || String(error));
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

if (failures.length) {
  console.error(`onboarding-restore-browser-check: FAIL (${failures.length})\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('onboarding-restore-browser-check: PASS — onboarding 2.0, restart draft, full restore continuity, unfinished resume, no-plan and long-break safety.');
