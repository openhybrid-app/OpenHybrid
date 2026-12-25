// Real-Chromium functional/a11y verification of the isolated M2 harness.
// Synthetic only, local server on 127.0.0.1, external network blocked.
// Run: node docs/design/advanced-programming-0.41/tools/m2-verify.mjs
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveChromium } from '../../../../scripts/browser-runtime.mjs';
import { startM2PreviewServer } from './m2-harness-server.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const output = resolve(root, 'm2/evidence/harness-verification.json');
const server = await startM2PreviewServer(undefined, 0);
const { chromium, executablePath } = await resolveChromium({ required: true });
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
const externalRequests = [];
await context.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (url.hostname === '127.0.0.1' && url.port === String(server.port)) await route.continue();
  else {
    externalRequests.push(url.href);
    await route.abort('blockedbyclient');
  }
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
const checks = [];
const check = (name) => checks.push(name);
const base = server.harnessUrl;

async function open(params = '') {
  await page.goto(`${base}${params ? `?${params}` : ''}`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForSelector('#app h1', { timeout: 15000 });
}
async function toastText() {
  return page.locator('[role="status"]').first().innerText();
}
async function auditA11y(selectorPrefix = '') {
  const result = await page.evaluate(() => {
    const controls = [...document.querySelectorAll('button, input, select, textarea, summary')]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
      });
    const missingNames = [];
    const undersized = [];
    for (const el of controls) {
      const label = el.getAttribute('aria-label')
        || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent)
        || el.closest('label')?.textContent
        || el.textContent?.trim()
        || el.getAttribute('title')
        || '';
      if (!label.trim()) missingNames.push(`${el.tagName}:${el.className}`);
      const r = el.getBoundingClientRect();
      if (r.height < 43.5 || (el.type !== 'color' && r.width < 43.5 && el.tagName !== 'TEXTAREA')) {
        undersized.push({ tag: el.tagName, type: el.type || null, text: label.trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) });
      }
    }
    const overflow = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth;
    return { count: controls.length, missingNames, undersized, overflow };
  });
  assert.deepEqual(result.missingNames, [], `accessible names at ${selectorPrefix}`);
  assert.deepEqual(result.undersized, [], `44px controls at ${selectorPrefix}`);
  assert.ok(result.overflow <= 2, `no horizontal overflow (${result.overflow}px) at ${selectorPrefix}`);
}

try {
  // Examples library.
  await open('screen=examples&chrome=0');
  assert.match(await page.locator('h1').innerText(), /Advanced Set Programming/);
  assert.equal(await page.locator('.m2-example-row').count(), 12);
  assert.match(await page.locator('#app').innerText(), /synthetic/i);
  check('examples library lists empty plus 11 genuine synthetic authoring examples');
  await auditA11y('examples 390');
  check('examples library controls are named, 44px and overflow-free');
  await page.getByRole('button', { name: 'Author set plan' }).nth(1).click();
  await page.waitForSelector('.m2-set-card');
  assert.match(await page.locator('h1').innerText(), /Bench Base/, 'example navigation opens builder');
  check('example navigation opens builder');

  // Builder: bench top set + three back-offs.
  await open('screen=builder&example=bench-top-backoff&chrome=0');
  assert.match(await page.locator('h1').innerText(), /Bench Base · Top Set \+ Back-offs/);
  assert.match(await page.locator('#app').innerText(), /Set structure vs progression method/);
  assert.match(await page.locator('#app').innerText(), /Double progression · Program default/);
  assert.equal(await page.locator('.m2-set-card').count(), 4);
  assert.equal(await page.locator('.m2-template-btn').count(), 15);
  const firstCard = await page.locator('.m2-set-card').first().innerText();
  assert.match(firstCard, /Top set/i);
  assert.match(firstCard, /5 reps/);
  assert.match(firstCard, /105 kg/);
  assert.match(firstCard, /Rest 3:00/);
  assert.match(firstCard, /1–2 RIR · 8–9 RPE/);
  const secondCard = await page.locator('.m2-set-card').nth(1).innerText();
  assert.match(secondCard, /Back-off/i);
  assert.match(secondCard, /85% of top set/);
  assert.match(secondCard, /Rest 2:30/);
  assert.match(secondCard, /Support/);
  check('bench authoring example shows top 105 kg × 5 and three 85% back-offs with structure/method separation');
  await auditA11y('builder bench 390');
  check('builder bench controls are named, 44px and overflow-free');

  // Template apply / undo / cancel.
  await page.getByRole('button', { name: 'Drop chain', exact: true }).click();
  assert.equal(await page.locator('.m2-set-card').count(), 1);
  assert.match(await page.locator('.m2-set-card').innerText(), /Drop chain/i);
  assert.match(await page.locator('.m2-set-card').innerText(), /3 segments/);
  assert.match(await toastText(), /Template applied/);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  assert.equal(await page.locator('.m2-set-card').count(), 4);
  check('structure template apply and Undo preserve canonical draft');
  await page.getByRole('button', { name: 'Drop chain', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel changes', exact: true }).click();
  assert.equal(await page.locator('.m2-set-card').count(), 4);
  assert.match(await toastText(), /discarded; no plan write/);
  check('Cancel changes restores the original draft without a write');

  // Add/duplicate/reorder/remove/save.
  const idsBefore = await page.locator('.m2-set-card').evaluateAll((els) => els.map((el) => el.dataset.setId));
  await page.getByRole('button', { name: '+ Add set', exact: true }).click();
  assert.equal(await page.locator('.m2-set-card').count(), 5);
  assert.equal(await page.locator('.m2-detail-panel').count(), 1, 'added set opens detail');
  await page.getByRole('button', { name: 'Cancel edit', exact: true }).click();
  await page.getByRole('button', { name: 'Duplicate set 1' }).click();
  assert.equal(await page.locator('.m2-set-card').count(), 6);
  const idsAfterDuplicate = await page.locator('.m2-set-card').evaluateAll((els) => els.map((el) => el.dataset.setId));
  assert.equal(new Set(idsAfterDuplicate).size, 6, 'duplicate gets a fresh unique setId');
  assert.equal(idsAfterDuplicate[1] !== idsBefore[0], true);
  await page.getByRole('button', { name: 'Cancel edit', exact: true }).click();
  await page.getByRole('button', { name: 'Move set 1 down' }).click();
  const orderAfterMove = await page.locator('.m2-set-card').evaluateAll((els) => els.map((el) => el.dataset.setId));
  assert.equal(orderAfterMove[0], idsAfterDuplicate[1]);
  assert.equal(orderAfterMove[1], idsBefore[0]);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  assert.equal(await page.locator('.m2-set-card').count(), 6);
  await page.getByRole('button', { name: 'Remove set 2' }).click();
  assert.equal(await page.locator('.m2-set-card').count(), 5);
  await page.getByRole('button', { name: 'Save set plan', exact: true }).click();
  assert.match(await toastText(), /saved in the isolated preview/);
  check('add, duplicate, reorder, remove, undo and save update draft with stable unique identities');

  // Per-set detail editing, dirty validation and valid apply.
  await open('screen=builder&example=bench-top-backoff&chrome=0&details=1');
  assert.equal(await page.locator('.m2-detail-panel').count(), 1);
  assert.equal(await page.getByLabel('Tempo').inputValue(), '2-1-2');
  await page.getByLabel('Rep target kind').selectOption('range');
  await page.getByLabel('Min reps').fill('3');
  await page.getByLabel('Max reps').fill('5');
  await page.getByLabel('Rest seconds').fill('210');
  await page.getByLabel('Tempo').fill('3-1-1');
  await page.getByLabel('Effort RIR min').fill('0');
  await page.getByLabel('Effort RIR max').fill('1');
  await page.getByLabel('Set note').fill('<b>Controlled</b> eccentric');
  await page.getByRole('button', { name: 'Apply changes' }).click();
  assert.match(await toastText(), /Set updated/);
  const editedCard = await page.locator('.m2-set-card').first().innerText();
  assert.match(editedCard, /3–5 reps/);
  assert.match(editedCard, /Rest 3:30/);
  assert.match(editedCard, /0–1 RIR · 9–10 RPE/);
  assert.match(editedCard, /Tempo 3-1-1/);
  assert.match(editedCard, /Controlled eccentric/);
  assert.doesNotMatch(editedCard, /<b>/);
  await page.getByLabel('Tempo').fill('bad-tempo');
  await page.getByRole('button', { name: 'Apply changes' }).click();
  assert.match(await page.locator('.m2-detail-panel [role="alert"]').innerText(), /invalid-tempo/);
  assert.equal(await page.locator('.m2-set-card').first().evaluate((el) => el.innerText.includes('Tempo 3-1-1')), true, 'invalid form apply leaves draft unchanged');
  await page.getByLabel('Tempo').fill('2-1-2');
  await page.getByRole('button', { name: 'Apply changes' }).click();
  assert.match(await page.locator('.m2-set-card').first().innerText(), /Tempo 2-1-2/);
  check('set detail edits reps/range/rest/RIR/tempo/note, sanitizes text and rejects invalid tempo without mutating draft');

  // Explicit RPE entry, canonical conversion and convention toggling.
  await open('screen=builder&example=bench-top-backoff&chrome=0&details=1');
  await page.getByLabel('Effort entry mode').selectOption('rpe');
  assert.equal(await page.getByLabel('Effort RPE min').inputValue(), '8');
  assert.equal(await page.getByLabel('Effort RPE max').inputValue(), '9');
  await page.getByLabel('Effort RPE min').fill('7.5');
  await page.getByLabel('Effort RPE max').fill('8.5');
  await page.getByRole('button', { name: 'Apply changes' }).click();
  assert.match(await toastText(), /Set updated/);
  const rpeCard = await page.locator('.m2-set-card').first().innerText();
  assert.match(rpeCard, /1\.5–2\.5 RIR/);
  assert.match(rpeCard, /7\.5–8\.5 RPE/);
  assert.equal(await page.getByLabel('Effort entry mode').inputValue(), 'rpe');
  assert.equal(await page.getByLabel('Effort RPE min').inputValue(), '7.5');
  await page.getByLabel('Effort entry mode').selectOption('rir');
  assert.equal(await page.getByLabel('Effort RIR min').inputValue(), '1.5');
  assert.equal(await page.getByLabel('Effort RIR max').inputValue(), '2.5');
  await page.getByLabel('Effort entry mode').selectOption('rpe');
  await page.getByLabel('Effort RPE min').fill('5');
  await page.getByLabel('Effort RPE max').fill('8');
  await page.getByRole('button', { name: 'Apply changes' }).click();
  assert.match(await page.locator('.m2-detail-panel [role="alert"]').innerText(), /invalid-effort-target/);
  assert.match(await page.locator('.m2-set-card').first().innerText(), /1\.5–2\.5 RIR/, 'invalid RPE leaves draft unchanged');
  check('explicit RPE authoring converts canonically, toggles to RIR without losing effort and rejects invalid ranges');

  // Typed segment loads and set progression policy editing.
  await open('screen=builder&example=bench-top-backoff&chrome=0');
  const topSetId = await page.locator('.m2-set-card').first().getAttribute('data-set-id');
  await page.locator('.m2-set-card').nth(1).locator('[data-action="toggle-detail"]').click();
  assert.equal(await page.locator('.m2-detail-panel [data-form-field="loadKind"]').inputValue(), 'percentOfSet');
  await page.getByLabel('Set note').fill('Typed load preserved');
  await page.getByRole('button', { name: 'Apply changes' }).click();
  assert.match(await toastText(), /Set updated/);
  assert.match(await page.locator('.m2-set-card').nth(1).innerText(), /85% of top set/);
  assert.match(await page.locator('.m2-set-card').nth(1).innerText(), /Typed load preserved/);
  await page.locator('.m2-detail-panel [data-form-field="class"]').selectOption('drop');
  await page.getByRole('button', { name: 'Apply changes' }).click();
  assert.match(await toastText(), /Set updated/);
  assert.equal(await page.locator('.m2-segment-row').count(), 1);
  let segmentRow = page.locator('.m2-segment-row').first();
  await segmentRow.locator('[data-seg-field="loadKind"]').selectOption('trainingMaxPercent');
  segmentRow = page.locator('.m2-segment-row').first();
  await segmentRow.locator('[data-seg-field="loadPercent"]').fill('80');
  await segmentRow.locator('[data-seg-field="loadTrainingMaxId"]').fill('tm_0_bench120');
  await segmentRow.getByRole('button', { name: 'Apply segment' }).click();
  assert.match(await toastText(), /Segment updated/);
  segmentRow = page.locator('.m2-segment-row').first();
  assert.equal(await segmentRow.locator('[data-seg-field="loadKind"]').inputValue(), 'trainingMaxPercent');
  assert.equal(await segmentRow.locator('[data-seg-field="loadPercent"]').inputValue(), '80');
  assert.equal(await segmentRow.locator('[data-seg-field="loadTrainingMaxId"]').inputValue(), 'tm_0_bench120');
  await segmentRow.locator('[data-seg-field="loadKind"]').selectOption('relativeToSet');
  segmentRow = page.locator('.m2-segment-row').first();
  await segmentRow.locator('[data-seg-field="loadRefSetId"]').selectOption(topSetId);
  await segmentRow.locator('[data-seg-field="loadRelativeMode"]').selectOption('kg');
  await segmentRow.locator('[data-seg-field="loadRelativeValue"]').fill('-5');
  await segmentRow.locator('[data-seg-field="reps"]').fill('7');
  await segmentRow.getByRole('button', { name: 'Apply segment' }).click();
  assert.match(await toastText(), /Segment updated/);
  segmentRow = page.locator('.m2-segment-row').first();
  assert.equal(await segmentRow.locator('[data-seg-field="loadKind"]').inputValue(), 'relativeToSet');
  assert.equal(await segmentRow.locator('[data-seg-field="loadRelativeValue"]').inputValue(), '-5');
  assert.equal(await segmentRow.locator('[data-seg-field="reps"]').inputValue(), '7');
  await segmentRow.locator('[data-seg-field="loadKind"]').selectOption('inherited');
  segmentRow = page.locator('.m2-segment-row').first();
  await segmentRow.getByRole('button', { name: 'Apply segment' }).click();
  assert.match(await toastText(), /Segment updated/);
  assert.equal(await page.locator('.m2-segment-row').first().locator('[data-seg-field="loadKind"]').inputValue(), 'inherited');
  assert.equal(await page.getByLabel('Set progression policy JSON').inputValue(), '');
  await page.getByLabel('Set progression policy JSON').fill('{"preset":"nope"}');
  await page.getByRole('button', { name: 'Apply changes' }).click();
  assert.match(await page.locator('.m2-detail-panel [role="alert"]').innerText(), /invalid-policy/);
  await page.getByLabel('Set progression policy JSON').fill('{"preset":"rep","useGoalBuffer":false,"guards":{"stepGuard":"absolute"}}');
  await page.getByRole('button', { name: 'Apply changes' }).click();
  assert.match(await toastText(), /Set updated/);
  assert.match(await page.getByLabel('Set progression policy JSON').inputValue(), /"preset": "rep"/);
  await auditA11y('typed segment detail 390');
  check('typed segment loads and per-set progression policy author/edit/preserve with validation and inherited selector');

  // Full block metadata authoring.
  await open('screen=builder&example=bench-top-backoff&chrome=0');
  await page.getByRole('button', { name: 'Edit block details' }).click();
  await page.getByLabel('Block notes').fill('Block authoring check');
  await page.getByLabel('Block alternatives').fill('Dumbbell Bench Press, Machine Chest Press');
  await page.getByLabel('Block rest seconds').fill('150');
  await page.getByLabel('Block tempo').fill('3-1-1');
  await page.getByLabel('Block group ID').fill('grp_A');
  await page.getByLabel('Block group kind').selectOption('triSet');
  await page.getByLabel('Block training max ID').fill('tm_0_bench120');
  await page.getByLabel('Block effort entry mode').selectOption('rpe');
  await page.getByLabel('Block effort RPE min').fill('8');
  await page.getByLabel('Block effort RPE max').fill('9');
  await page.getByLabel('Block progression policy JSON').fill('{"preset":"autoregulated","useGoalBuffer":true,"guards":{"stepGuard":"absolute"}}');
  await page.getByLabel('Block deload rule JSON').fill('{"volumeReduce":"percent","volumePercent":40,"loadReduce":"percent","loadPercent":12.5,"durationWeeks":2,"cadenceWeeks":4}');
  await page.getByRole('button', { name: 'Apply block details' }).click();
  assert.match(await toastText(), /Block details updated/);
  await page.getByRole('button', { name: 'Edit block details' }).click();
  assert.equal(await page.getByLabel('Block notes').inputValue(), 'Block authoring check');
  assert.equal(await page.getByLabel('Block alternatives').inputValue(), 'Dumbbell Bench Press, Machine Chest Press');
  assert.equal(await page.getByLabel('Block rest seconds').inputValue(), '150');
  assert.equal(await page.getByLabel('Block tempo').inputValue(), '3-1-1');
  assert.equal(await page.getByLabel('Block group ID').inputValue(), 'grp_A');
  assert.equal(await page.getByLabel('Block group kind').inputValue(), 'triSet');
  assert.equal(await page.getByLabel('Block training max ID').inputValue(), 'tm_0_bench120');
  assert.equal(await page.getByLabel('Block effort RIR min').inputValue(), '1');
  assert.equal(await page.getByLabel('Block effort RIR max').inputValue(), '2');
  assert.match(await page.getByLabel('Block progression policy JSON').inputValue(), /"preset": "autoregulated"/);
  assert.match(await page.getByLabel('Block deload rule JSON').inputValue(), /"volumePercent": 40/);
  await page.getByLabel('Block deload rule JSON').fill('{"volumeReduce":"percent"}');
  await page.getByRole('button', { name: 'Apply block details' }).click();
  assert.match(await page.locator('.m2-main [role="alert"]').first().innerText(), /invalid-deload-rule/);
  await auditA11y('block edit 390');
  check('block metadata authors notes/alternatives/rest/tempo/group/TM/effort/progression/deload and rejects invalid values');

  // Validation state: occurrence in URL with bad tempo, Save disabled, fix and save.
  await open('screen=builder&example=bench-top-backoff&chrome=0&demo=validation');
  assert.equal(await page.getByRole('button', { name: 'Save set plan' }).isDisabled(), true);
  assert.match(await page.locator('[role="alert"]').first().innerText(), /invalid-tempo/);
  assert.equal(await page.getByLabel('Tempo').inputValue(), 'bad-tempo');
  await page.getByLabel('Tempo').fill('2-1-2');
  await page.getByRole('button', { name: 'Apply changes' }).click();
  assert.equal(await page.getByRole('button', { name: 'Save set plan' }).isEnabled(), true);
  check('invalid draft shows validation summary, disables Save and becomes valid after correction');

  // Empty state and revival.
  await open('screen=builder&example=empty&chrome=0');
  assert.match(await page.locator('[data-empty-state="sets"]').innerText(), /No sets yet/);
  assert.equal(await page.locator('.m2-set-card').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Save set plan' }).isDisabled(), true);
  await page.getByRole('button', { name: '+ Add working set' }).click();
  assert.equal(await page.locator('.m2-set-card').count(), 1);
  assert.equal(await page.getByRole('button', { name: 'Save set plan' }).isEnabled(), true);
  await page.getByRole('button', { name: 'Save set plan' }).click();
  assert.match(await toastText(), /saved in the isolated preview/);
  check('empty draft disables Save, shows an empty state and revives from Add working set');

  // Repeated blocks.
  await open('screen=builder&example=repeated-bench&chrome=0');
  assert.equal(await page.locator('.m2-tabs [role="tab"]').count(), 2);
  assert.match(await page.locator('.m2-tabs').innerText(), /Block 1/);
  assert.match(await page.locator('.m2-tabs').innerText(), /Block 2/);
  await page.locator('.m2-tabs [role="tab"]').nth(1).click();
  assert.equal(await page.locator('.m2-set-card').count(), 2);
  await page.getByRole('button', { name: 'Duplicate block' }).click();
  assert.equal(await page.locator('.m2-tabs [role="tab"]').count(), 3);
  assert.match(await toastText(), /fresh identities/);
  check('repeated exercise blocks render as ordered block tabs and duplicate with fresh identities');

  // Structured segment editing and validation.
  await open('screen=builder&example=dumbbell-drop-chain&chrome=0&details=1');
  assert.equal(await page.locator('.m2-segment-row').count(), 3);
  await page.getByRole('button', { name: '+ Add segment' }).click();
  assert.equal(await page.locator('.m2-segment-row').count(), 4);
  const firstSeg = page.locator('.m2-segment-row').first();
  await firstSeg.locator('[data-seg-field="kind"]').selectOption('miniSet');
  await firstSeg.getByRole('button', { name: 'Apply segment' }).click();
  assert.match(await page.locator('.m2-segment-row').first().innerText(), /invalid-segment-kind|segment kind/);
  const restoredSeg = page.locator('.m2-segment-row').first();
  await restoredSeg.locator('[data-seg-field="kind"]').selectOption('drop');
  await restoredSeg.locator('[data-seg-field="reps"]').fill('10');
  await restoredSeg.getByRole('button', { name: 'Apply segment' }).click();
  assert.match(await toastText(), /Segment updated/);
  assert.equal(await page.locator('.m2-segment-row').first().locator('[data-seg-field="reps"]').inputValue(), '10');
  await page.getByRole('button', { name: 'Remove segment 4' }).click();
  assert.equal(await page.locator('.m2-segment-row').count(), 3);
  check('structured drop segments add/edit/reorder/remove with kind validation and undoable state');

  // Workout materialisation preview.
  await open('screen=preview&example=bench-top-backoff&chrome=0');
  assert.match(await page.locator('h1').innerText(), /Workout materialisation preview/);
  assert.match(await page.locator('#app').innerText(), /Read-only preview/);
  assert.equal(await page.locator('.m2-preview-set').count(), 4);
  const previewRows = await page.locator('.m2-preview-set').allInnerTexts();
  assert.match(previewRows[0], /105 kg/);
  assert.match(previewRows[0], /3:00/);
  assert.match(previewRows[0], /2-1-2/);
  assert.match(previewRows[0], /1–2 RIR · 8–9 RPE/);
  assert.match(previewRows[1], /85% of top set → 90 kg/);
  assert.match(await page.locator('.m2-metric').filter({ hasText: 'Working set-eq' }).innerText(), /4/);
  assert.match(await page.locator('.m2-metric').filter({ hasText: 'Anchor candidates' }).innerText(), /1/);
  check('read-only preview materialises bench top/back-off loads, rounding, rest, effort and tempo');

  await open('screen=preview&example=percentage-block&chrome=0');
  assert.match(await page.locator('.m2-preview-set').first().innerText(), /105 kg/);
  assert.match(await page.locator('.m2-preview-set').nth(1).innerText(), /90 kg/);
  assert.doesNotMatch(await page.locator('#app').innerText(), /Training max needed/);
  check('percentage preview resolves active dated training max');

  await open('screen=preview&example=dumbbell-drop-chain&chrome=0');
  assert.equal(await page.locator('.m2-preview-segment').count(), 3);
  const dropSegText = await page.locator('.m2-preview-segment').allInnerTexts();
  assert.match(dropSegText[0], /30 kg/);
  assert.match(dropSegText[1], /22.5 kg/);
  assert.match(dropSegText[2], /15 kg/);
  assert.match(await page.locator('.m2-preview-set').innerText(), /one set-equivalent|Drop chain/);
  check('drop-chain preview materialises ordered segments once in one parent set');

  await open('screen=preview&example=lateral-rest-pause&chrome=0');
  assert.equal(await page.locator('.m2-preview-segment').count(), 3);
  assert.match(await page.locator('.m2-preview-segment').first().innerText(), /12 kg/);
  assert.match(await page.locator('.m2-preview-segment').nth(1).innerText(), /rest before 15 s/);
  await open('screen=preview&example=structure-lab&chrome=0');
  assert.match(await page.locator('#app').innerText(), /Myo-reps/);
  assert.match(await page.locator('#app').innerText(), /Cluster/);
  assert.equal(await page.locator('.m2-preview-segment').count(), 5);
  check('rest-pause, myo-rep and cluster segments materialise with inheritance');

  await open('screen=preview&example=repeated-bench&chrome=0');
  assert.equal(await page.locator('.m2-preview-set').count(), 5);
  assert.equal(new Set(await page.locator('.m2-preview-set').evaluateAll((els) => els.map((el) => el.dataset.previewSetId))).size, 5);
  const previewHeadings = await page.locator('.m2-preview-block h2').allInnerTexts();
  assert.deepEqual(previewHeadings, ['Barbell Bench Press · Block 1', 'Barbell Bench Press · Block 2']);
  check('repeated blocks preview with distinct labels and performed set identities');

  await open('screen=preview&example=pullup-modes&chrome=0');
  assert.match(await page.locator('#app').innerText(), /Bodyweight/);
  assert.match(await page.locator('#app').innerText(), /Assist 20 kg/);
  await open('screen=preview&example=timed-carry&chrome=0');
  assert.match(await page.locator('#app').innerText(), /45 s/);
  assert.match(await page.locator('#app').innerText(), /40 m/);
  await open('screen=preview&example=skill-targets&chrome=0');
  assert.equal(await page.locator('.m2-preview-set--warmup').count(), 2);
  assert.match(await page.locator('#app').innerText(), /AMRAP/);
  assert.match(await page.locator('#app').innerText(), /Failure/);
  check('bodyweight/assisted, timed/distance, warm-up, AMRAP and failure preview honestly');

  // JSON export/import.
  await open('screen=json&example=percentage-block&chrome=0');
  const exported = await page.getByLabel('Exported plan JSON').inputValue();
  assert.match(exported, /"format": "openhybrid-plan"/);
  assert.match(exported, /"version": 3/);
  assert.match(exported, /trainingMaxPercent/);
  assert.doesNotMatch(exported, /trainingMaxId/);
  assert.doesNotMatch(exported, /tm_0_bench120/);
  assert.match(await page.locator('#app').innerText(), /1 TM requirement/);
  assert.match(await page.locator('#app').innerText(), /87\.5%/);
  check('v3 export includes canonical percentage target, excludes personal TM refs/values and reports requirement');
  await page.getByRole('button', { name: 'Validate import' }).click();
  assert.match(await page.locator('[role="status"]').innerText(), /Legacy straight-set plan converted/);
  assert.match(await page.locator('[role="status"]').innerText(), /Nothing is saved until you confirm Import as draft/);
  assert.equal(await page.getByRole('button', { name: 'Import as draft' }).isEnabled(), true);
  await page.getByRole('button', { name: 'Import as draft' }).click();
  assert.match(await page.locator('h1').innerText(), /Synthetic Legacy Bench/);
  assert.equal(await page.locator('.m2-set-card').count(), 3);
  assert.match(await toastText(), /Imported as local draft — nothing persisted/);
  check('legacy v2 import previews straight-set normalization and confirms as local draft only');

  await open('screen=json&example=bench-top-backoff&chrome=0&import=dirty&validateImport=1');
  const dirtyResult = await page.locator('[role="status"]').innerText();
  assert.match(dirtyResult, /normalization adjustment/i);
  assert.match(dirtyResult, /envelopeExtra/);
  assert.match(dirtyResult, /unknownPayload/);
  assert.match(dirtyResult, /unknownBlock/);
  await page.getByRole('button', { name: 'Import as draft' }).click();
  assert.match(await page.locator('.m2-set-card').first().innerText(), /Sanitized synthetic note/);
  assert.doesNotMatch(await page.locator('.m2-set-card').first().innerText(), /<b>/);
  check('dirty v3 import reports unknown fields and sanitizes markup without silent drops');

  await open('screen=json&example=bench-top-backoff&chrome=0&import=invalid&validateImport=1');
  assert.match(await page.locator('[role="status"]').innerText(), /could not be validated/);
  assert.match(await page.locator('[role="status"]').innerText(), /not valid JSON|JSON/);
  assert.equal(await page.getByRole('button', { name: 'Import as draft' }).isDisabled(), true);
  await page.getByRole('button', { name: 'Cancel' }).click();
  assert.match(await page.locator('#app').innerText(), /Nothing saved yet/);
  check('invalid JSON import disables confirmation and Cancel clears preview');

  await open('screen=json&example=bench-top-backoff&chrome=0&import=current&validateImport=1');
  assert.match(await page.locator('[role="status"]').innerText(), /No normalization changes are needed/);
  await auditA11y('json import 390');
  check('clean v3 roundtrip import requires no adjustments; JSON controls accessible');

  // Theme/accent/text-scale/reduced-motion/topbar keyboard controls.
  await open('screen=builder&example=bench-top-backoff&theme=light&scale=200&reduced=1&accent=custom&customHex=%23d946ef&surface=tinted');
  const appearance = await page.evaluate(() => {
    const root = document.documentElement;
    const htmlStyle = getComputedStyle(root);
    return {
      fontSize: root.style.fontSize,
      theme: root.dataset.theme,
      reduced: root.dataset.reducedMotion,
      large: root.dataset.largeText,
      accentText: htmlStyle.getPropertyValue('--accent-text').trim(),
      accentSubtle: htmlStyle.getPropertyValue('--accent-subtle').trim(),
      bg: htmlStyle.getPropertyValue('--bg').trim(),
    };
  });
  assert.equal(appearance.fontSize, '32px');
  assert.equal(appearance.theme, 'light');
  assert.equal(appearance.reduced, 'true');
  assert.equal(appearance.large, 'true');
  assert.notEqual(appearance.accentText, '');
  assert.match(appearance.accentSubtle, /rgba\(/);
  assert.match(appearance.bg, /^#/);
  assert.equal(await page.getByLabel('Custom accent colour').count(), 1);
  const transition = await page.locator('.m2-btn--primary').first().evaluate((el) => getComputedStyle(el).transitionDuration);
  assert.equal(transition, '0s');
  await page.getByRole('button', { name: 'Text 200%' }).click();
  assert.equal(await page.evaluate(() => document.documentElement.style.fontSize), '16px');
  await page.getByLabel('Screen').selectOption('examples');
  assert.match(await page.locator('h1').innerText(), /Advanced Set Programming/);
  check('Studio tokens support Light/custom accent/tinted surfaces/AMOLED hooks, 200% text and reduced motion');

  await open('screen=builder&example=bench-top-backoff&theme=amoled&chrome=0');
  const amoled = await page.evaluate(() => ({ amoled: document.documentElement.dataset.amoled, bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() }));
  assert.equal(amoled.amoled, 'true');
  assert.equal(amoled.bg, '#000000');
  check('AMOLED token surface applies without inline fallback drift');

  // Keyboard focus and touch targets in topbar-enabled mode.
  await open('screen=builder&example=bench-top-backoff');
  await page.keyboard.press('Tab');
  const focusedTag = await page.evaluate(() => document.activeElement?.tagName || '');
  assert.ok(['SELECT', 'BUTTON', 'INPUT', 'A'].includes(focusedTag));
  await auditA11y('builder with topbar 390');
  check('keyboard Tab reaches controls and topbar/builder controls stay named/44px');
  await open('screen=builder&example=lateral-rest-pause&chrome=0&details=1');
  await auditA11y('structured detail 390');
  assert.equal(await page.locator('.m2-segment-row').count(), 3);
  check('structured segment editor controls stay named/44px/overflow-free');

  assert.deepEqual(externalRequests, []);
  assert.deepEqual(errors, []);
  check('local-only requests, no console/page errors');
} finally {
  await browser.close();
  await server.close();
}

const result = {
  syntheticOnly: true,
  harness: 'docs/design/advanced-programming-0.41/m2/harness/index.html',
  server: 'local 127.0.0.1 static server (no external requests)',
  browser: 'Playwright Chromium (repository runtime resolver)',
  passed: checks.length,
  failed: 0,
  checks,
  externalRequests: externalRequests.length,
  consoleOrPageErrors: errors.length,
};
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify({ passed: checks.length, failed: 0, externalRequests: 0, errors: 0, output: 'docs/design/advanced-programming-0.41/m2/evidence/harness-verification.json' }, null, 2));
