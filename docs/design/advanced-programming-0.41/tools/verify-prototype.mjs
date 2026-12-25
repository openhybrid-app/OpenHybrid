// Functional smoke check of the isolated design prototype (synthetic data only).
// Run: node docs/design/advanced-programming-0.41/tools/verify-prototype.mjs
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveChromium } from '../../../../scripts/browser-runtime.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const output = resolve(root, 'evidence/prototype-verification.json');
const url = pathToFileURL(resolve(root, 'prototypes/index.html')).href;
const { chromium, executablePath } = await resolveChromium({ required: true });
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
const requests = [];
await context.route('**/*', async (route) => {
  const u = new URL(route.request().url());
  requests.push(u.protocol === 'file:' ? 'local' : u.origin);
  if (u.protocol === 'file:' || u.protocol === 'about:') await route.continue();
  else await route.abort('blockedbyclient');
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });

const checks = [];
const check = (name, fn) => { fn(); checks.push(name); };

await page.goto(`${url}?screen=program&theme=dark`, { waitUntil: 'load' });
await page.evaluate(() => document.fonts?.ready);

assert.match(await page.locator('h1').innerText(), /Strength \+ 10K/);
checks.push('program editor renders');

await page.getByRole('tab', { name: 'Progression', exact: true }).click();
checks.push('progression tab available');

await page.getByRole('button', { name: /Change/ }).first().click();
await page.waitForSelector('h2:has-text("Progression rule")');
await page.getByRole('radio', { name: /Linear/ }).click();
assert.match(await page.locator('.inset--accent').innerText(), /next 107\.5×5/);
checks.push('method selector updates live example');

await page.getByRole('button', { name: /Save rule/ }).click();
assert.match(await page.locator('[role="status"]').innerText(), /saved in the prototype/);
checks.push('save rule shows toast');

await page.goto(`${url}?screen=program&theme=dark`, { waitUntil: 'load' });
await page.getByRole('button', { name: 'Edit set plan' }).click();
await page.waitForSelector('h2:has-text("Set plan")');
await page.getByRole('button', { name: /Drop chain/ }).click();
assert.match(await page.locator('.sheet-body').innerText(), /Drop set/);
checks.push('drop chain adds toggled structure');

await page.goto(`${url}?screen=simple&theme=light`, { waitUntil: 'load' });
assert.match(await page.locator('#simpleTitle').innerText(), /Barbell Bench Press/);
assert.match(await page.locator('.sheet-body').innerText(), /Sets and reps are all you need/);
await page.getByRole('button', { name: /Edit set plan/ }).click();
await page.waitForSelector('h2:has-text("Set plan")');
checks.push('simple target opens set builder');

await page.goto(`${url}?screen=workout&theme=dark`, { waitUntil: 'load' });
await page.getByRole('button', { name: /^Use target$/ }).click();
const weightVal = await page.locator('input[aria-label="TOP weight kg"]').inputValue();
assert.equal(weightVal, '107.5');
assert.equal(await page.locator('.tick.is-done').count(), 0);
assert.match(await page.locator('[role="status"]').innerText(), /not ticked/);
checks.push('Use target fills blank rows only');

await page.getByRole('button', { name: 'Why' }).first().click();
await page.waitForSelector('h2#whyTitle');
assert.match(await page.locator('.sheet-body').innerText(), /Round|rounding|Equipment/);
await page.getByRole('button', { name: 'Adjust for this session' }).click();
await page.waitForSelector('h2#overrideTitle');
await page.getByRole('radio', { name: /Make default for this exercise/ }).click();
await page.getByRole('button', { name: 'Save override' }).click();
await page.waitForSelector('h2#whyTitle');
assert.match(await page.locator('.sheet-body').innerText(), /Using your override for this session/);
await page.getByRole('button', { name: 'Clear override' }).click();
assert.doesNotMatch(await page.locator('.sheet-body').innerText(), /Using your override/);
checks.push('explanation/override flows update without error');

await page.goto(`${url}?screen=weekly-preview&theme=dark`, { waitUntil: 'load' });
await page.getByRole('button', { name: /Apply to 3 weeks/ }).click();
assert.match(await page.locator('[role="status"]').innerText(), /Applied to 3 open weeks/);
await page.getByRole('button', { name: /Undo/ }).click();
checks.push('weekly preview apply/undo');

await page.goto(`${url}?screen=deload&theme=light`, { waitUntil: 'load' });
await page.getByRole('button', { name: /Apply lighter week/ }).click();
assert.match(await page.locator('[role="status"]').innerText(), /applied to Week 6/i);
await page.getByRole('button', { name: /Undo/ }).click();
checks.push('deload preview apply/undo');

await page.goto(`${url}?screen=training-max&theme=dark`, { waitUntil: 'load' });
await page.getByRole('button', { name: 'Edit' }).nth(1).click();
await page.locator('[data-tm-input]').fill('122.5');
await page.getByRole('button', { name: /Save record/ }).click();
assert.match(await page.locator('.sheet-body').innerText(), /122\.5 kg/);
checks.push('training max edit creates new displayed record');

await page.goto(`${url}?screen=stall&theme=dark`, { waitUntil: 'load' });
await page.getByRole('button', { name: /Reduce load one step/ }).click();
assert.match(await page.locator('[role="status"]').innerText(), /27\.5 kg × 8 × 3/);
checks.push('stall preview action');

await page.goto(`${url}?screen=receipt&theme=light`, { waitUntil: 'load' });
assert.match(await page.locator('h1').innerText(), /Upper strength/);
assert.match(await page.locator('.receipt-hero').innerText(), /4,020 kg/);
checks.push('receipt renders next-time rows');

const noExternal = requests.every((r) => r === 'local');
assert.equal(noExternal, true, `Unexpected external request: ${requests.filter((r) => r !== 'local').join(', ')}`);
assert.deepEqual(errors, []);
checks.push('local-only requests and no console/page errors');

await browser.close();
const result = {
  syntheticOnly: true,
  prototype: 'docs/design/advanced-programming-0.41/prototypes/index.html',
  browser: 'Playwright Chromium (repository runtime resolver)',
  checks,
  passed: checks.length,
  failed: 0,
  externalRequests: 0,
  consoleOrPageErrors: 0,
};
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
