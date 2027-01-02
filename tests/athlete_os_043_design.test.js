// ==========================================
// ATHLETE OS 0.43.0 M0 DESIGN PACKAGE TEST
// ------------------------------------------
// Documentation-only guard for the M0 design/evidence package. It proves:
//   • the M0 package exists, is indexed and complete for all 16 concepts;
//   • the interactive prototype is deterministic, synthetic-only and makes no
//     network code path;
//   • the package is isolated from runtime/staged/precache files;
//   • the committed visual evidence matches its manifest and carries no PNG
//     text metadata;
//   • docs local links resolve and M0 verification evidence records pass;
//   • the frozen 0.42.1 base commit is documented for reconciliation.
// No production runtime behaviour is asserted here.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync, readdirSync, statSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { scanPathBuffer } from '../scripts/lib/privacy-scan.mjs';
import { stageWebRoot } from '../scripts/stage-web-root.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESIGN = path.join(ROOT, 'docs/design/athlete-os-0.43.0');

const REQUIRED_DOCS = [
  'README.md',
  '01-current-state-audit.md',
  '02-feature-preservation-matrix.md',
  '03-competitive-research.md',
  '04-product-information-architecture.md',
  '05-navigation-and-discoverability.md',
  '06-visual-system-and-responsive-layouts.md',
  '07-personalisation-and-appearance.md',
  '08-desktop-and-tablet.md',
  '09-nutrition-and-food-tracking.md',
  '10-coaching-calculation-contracts.md',
  '11-shared-data-model-and-schema-evolution.md',
  '12-self-hosting-and-sync-architecture.md',
  '13-privacy-security-threat-model.md',
  '14-performance-and-storage-budgets.md',
  '15-migration-and-rollback-strategy.md',
  '16-milestone-dependencies-and-sequence.md',
  '17-acceptance-criteria-and-verification-strategy.md',
  '18-risks-and-owner-decisions.md',
  '19-sync-protocol-appendix.md',
  '20-synthetic-fixtures-plan.md',
  'M0-REVIEW-CORRECTIONS.md',
  'RECONCILIATION-0.42.1.md'
];

function walk(dir, filter = () => true) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, filter));
    else if (filter(full)) out.push(full);
  }
  return out;
}

test('M0 design package has all required architecture/design documents and index links', () => {
  for (const file of REQUIRED_DOCS) assert.ok(existsSync(path.join(DESIGN, file)), `missing ${file}`);
  const readme = readFileSync(path.join(DESIGN, 'README.md'), 'utf8');
  assert.match(readme, /STOP FOR INDEPENDENT REVIEW/i);
  assert.match(readme, /opencode\/0\.43\.0-athlete-os/);
  assert.match(readme, /0827d841694b0147b6b4b31fb982fa2066897589/);
  assert.match(readme, /Version \*\*0\.43\.0\*\*/);
  assert.match(readme, /1667/);
  assert.match(readme, /16 \/ 16/i);
  for (const file of REQUIRED_DOCS) assert.ok(readme.includes(file), `README index missing link to ${file}`);
  const reconciliation = readFileSync(path.join(DESIGN, 'RECONCILIATION-0.42.1.md'), 'utf8');
  assert.match(reconciliation, /rebase --onto/);
  assert.match(reconciliation, /range-diff/);
  assert.match(reconciliation, /squash/);
  assert.match(reconciliation, /Do not|do not/);
});

test('all local markdown links inside the M0 package resolve', () => {
  const markdown = walk(DESIGN, (file) => file.endsWith('.md'));
  assert.ok(markdown.length >= REQUIRED_DOCS.length);
  const broken = [];
  let checked = 0;
  const linkRe = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const file of markdown) {
    const text = readFileSync(file, 'utf8');
    let match;
    while ((match = linkRe.exec(text))) {
      const raw = match[1].replace(/^<|>$/g, '');
      if (/^(https?:|mailto:|tel:|#)/i.test(raw)) continue;
      const target = raw.split('#')[0].split('?')[0];
      if (!target) continue;
      let decoded = target;
      try { decoded = decodeURIComponent(target); } catch { /* keep raw */ }
      const resolved = path.resolve(path.dirname(file), decoded);
      checked += 1;
      if (!existsSync(resolved)) broken.push(`${path.relative(ROOT, file)} -> ${raw}`);
    }
  }
  assert.ok(checked > 40, `expected the M0 docs/prototypes/gallery to have local links, got ${checked}`);
  assert.deepEqual(broken, [], `broken local markdown links:\n${broken.join('\n')}`);
});

test('prototype synthetic data is deterministic, internally consistent and synthetic-only', () => {
  const dataPath = path.join(DESIGN, 'prototypes/data.js');
  const appPath = path.join(DESIGN, 'prototypes/app.js');
  const dataSource = readFileSync(dataPath, 'utf8');
  const appSource = readFileSync(appPath, 'utf8');
  const load = () => {
    const context = { window: {} };
    vm.createContext(context);
    vm.runInContext(dataSource, context, { filename: 'data.js', timeout: 2000 });
    return context.window.ATHLETE_OS_DATA;
  };
  const first = load();
  const second = load();
  assert.equal(first.synthetic, true);
  assert.match(first.note, /Synthetic fixture/i);
  assert.deepEqual(JSON.parse(JSON.stringify(first)), JSON.parse(JSON.stringify(second)), 'synthetic prototype data must be deterministic');
  // Every referenced food id resolves; recipe totals and diary totals are coherent.
  for (const ingredient of first.recipe.ingredients) assert.ok(first.foods[ingredient.foodId], `missing food ${ingredient.foodId}`);
  for (const meal of first.diary.meals) {
    for (const entry of meal.entries) {
      if (entry.foodId) assert.ok(first.foods[entry.foodId], `diary missing food ${entry.foodId}`);
      assert.ok(entry.snapshot || entry.foodId);
    }
  }
  assert.ok(first.recipe.perServing.kcal > 0 && first.recipe.per100g.kcal > 0);
  assert.equal(Object.keys(first.foods).length >= 12, true);
  assert.equal(first.appearance.accents.length, 8);
  assert.equal(first.appearance.icons.length, 8);
  assert.equal(first.conflicts.length, 3);
  assert.ok(first.conflicts.some((c) => c.state === 'protected'));
  // R2: observations, latest values, baselines and missing data stay separate.
  assert.equal(first.home.readiness.today.hrv, null);
  assert.equal(first.home.readiness.latest.hrv.value, '61 ms');
  assert.equal(first.home.readiness.latest.hrv.date, '3 Jan');
  assert.equal(first.home.readiness.baseline.hrv, '58 ms');
  assert.ok(first.home.readiness.signals.includes('HRV not recorded today'));
  assert.ok(!first.home.readiness.signals.includes('HRV 61 ms'));
  assert.ok(!/No HRV recorded this week/.test(JSON.stringify(first.weeklyReview)));
  assert.equal(first.historyRecords.length >= 6, true);
  // R1: navigation preserves the five-item default and History primary destination.
  assert.equal(first.navigation.defaultMode, 'five');
  assert.equal(JSON.stringify(first.navigation.modes[0].items), JSON.stringify(['Home', 'Train', 'History', 'Analytics', 'Plans']));
  assert.ok(first.navigation.concepts.every((c) => `${c.name} ${c.summary}`.toLowerCase().includes('five-item')));
  // No network/storage code path in the isolated prototype files.
  for (const source of [dataSource, appSource]) {
    assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/);
    assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB\.open/);
  }
  assert.doesNotMatch(dataSource, /Math\.random\s*\(/);
  assert.doesNotMatch(dataSource, /\/Users\/|@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  const html = readFileSync(path.join(DESIGN, 'prototypes/prototype.html'), 'utf8');
  const launcher = readFileSync(path.join(DESIGN, 'prototypes/index.html'), 'utf8');
  for (const page of [html, launcher]) {
    assert.doesNotMatch(page, /<(?:script|img|link)[^>]+(?:src|href)=["']https?:\/\//i);
  }
});

test('M0 review corrections R1–R4 evidence and fixtures exist', () => {
  for (const file of [
    'verification/fixtures/detector-failures.html',
    'verification/fixtures/detector-exceptions.html'
  ]) assert.ok(existsSync(path.join(DESIGN, file)), `missing R4 fixture ${file}`);
  const failures = readFileSync(path.join(DESIGN, 'verification/fixtures/detector-failures.html'), 'utf8');
  for (const rule of ['truncated-content', 'container-clip', 'clipped-svg-text', 'small-control', 'viewport-clip']) {
    assert.ok(failures.includes(rule), `R4 failure fixture missing ${rule}`);
  }
  const corrections = readFileSync(path.join(DESIGN, 'M0-REVIEW-CORRECTIONS.md'), 'utf8');
  for (const id of ['R1', 'R2', 'R3', 'R4', 'D1', 'D2', 'D19']) assert.ok(corrections.includes(id), `corrections missing ${id}`);
  const nav = readFileSync(path.join(DESIGN, '05-navigation-and-discoverability.md'), 'utf8');
  assert.match(nav, /Home \| Train \| History \| Analytics \| Plans/);
  assert.match(nav, /No sixth or seventh/);
  const storage = readFileSync(path.join(DESIGN, '07-personalisation-and-appearance.md'), 'utf8');
  assert.match(storage, /settings\.ui\.home/);
  assert.match(storage, /settings\.studio3/);
  const layout = JSON.parse(readFileSync(path.join(DESIGN, 'verification/layout-measurements.json'), 'utf8'));
  assert.ok(layout.detectorRegression, 'R4 detector regression evidence missing');
  assert.deepEqual(layout.detectorRegression.missing, []);
  assert.equal(layout.detectorRegression.exceptionsFocus.length, 0);
  assert.ok(layout.rows.some((r) => r.route === 'history'));
  assert.ok(layout.rows.every((r) => Array.isArray(r.violations)));
});

test('gallery manifest covers all 16 required concepts and matches committed images', () => {
  const gallery = path.join(DESIGN, 'gallery');
  const manifest = JSON.parse(readFileSync(path.join(gallery, 'manifest.json'), 'utf8'));
  assert.equal(manifest.syntheticDataOnly, true);
  assert.equal(manifest.concepts.length, 16);
  for (const concept of manifest.concepts) {
    const shots = manifest.captures.filter((c) => c.concept === concept.id);
    assert.ok(shots.length >= 1, `concept ${concept.id} has no screenshot`);
  }
  assert.ok(manifest.captures.length >= 60, `expected broad capture coverage, got ${manifest.captures.length}`);
  assert.equal(manifest.comparisonSheets.length, 4);
  assert.equal(manifest.totalCaptures, manifest.captures.length);
  assert.equal(manifest.totalImages, manifest.captures.length + manifest.comparisonSheets.length);
  let sum = 0;
  for (const item of [...manifest.captures, ...manifest.comparisonSheets]) {
    const abs = path.join(ROOT, item.file);
    assert.ok(existsSync(abs), `missing gallery image ${item.file}`);
    assert.ok(abs.startsWith(gallery + path.sep), `gallery image escaped directory: ${item.file}`);
    assert.equal(statSync(abs).size, item.bytes, `byte size mismatch ${item.file}`);
    sum += item.bytes;
  }
  assert.equal(manifest.totalBytes, sum);
  assert.ok(manifest.totalBytes < 30 * 1024 * 1024, 'M0 gallery evidence exceeds 30 MiB budget');
  const pngsOnDisk = walk(gallery, (file) => file.endsWith('.png'));
  assert.equal(pngsOnDisk.length, manifest.totalImages, 'every committed PNG is listed in the manifest');
  const index = readFileSync(path.join(gallery, 'index.html'), 'utf8');
  assert.match(index, /M0 visual evidence gallery/);
  assert.match(index, new RegExp(String(manifest.totalCaptures)));
  for (const concept of manifest.concepts) assert.ok(index.includes(`concept-${concept.id}`), `gallery index missing concept ${concept.id}`);
  const readme = readFileSync(path.join(gallery, 'README.md'), 'utf8');
  assert.match(readme, /comparison-current-vs-proposed\.png/);
});

test('committed gallery PNGs contain no private text metadata or identifiers', () => {
  const gallery = path.join(DESIGN, 'gallery');
  const findings = [];
  for (const file of walk(gallery, (f) => f.endsWith('.png'))) {
    const relative = path.relative(ROOT, file);
    for (const finding of scanPathBuffer(readFileSync(file), relative)) {
      findings.push(`${relative}: ${finding.rule}`);
    }
  }
  assert.deepEqual(findings, [], `privacy findings in gallery evidence:\n${findings.join('\n')}`);
});

test('M0 verification evidence is complete and passing', () => {
  const layout = JSON.parse(readFileSync(path.join(DESIGN, 'verification/layout-measurements.json'), 'utf8'));
  const interactions = JSON.parse(readFileSync(path.join(DESIGN, 'verification/interaction-checks.json'), 'utf8'));
  assert.equal(layout.checksRun, layout.rows.length);
  assert.ok(layout.checksRun >= 380, `expected >=380 layout renders, got ${layout.checksRun}`);
  assert.deepEqual(layout.failures, []);
  assert.equal(layout.externalRequests, 0);
  assert.equal(layout.pageErrors, 0);
  assert.deepEqual(layout.widths, [320, 360, 390, 412, 768, 1024, 1280, 1440, 1920, 2560]);
  assert.ok(layout.rows.some((r) => r.text === 200));
  assert.ok(layout.rows.some((r) => r.theme === 'light'));
  assert.ok(layout.rows.some((r) => r.theme === 'black'));
  assert.equal(interactions.failed, 0);
  assert.equal(interactions.passed, interactions.total);
  assert.ok(interactions.total >= 90);
  for (const c of interactions.checks) assert.equal(c.pass, true, `interaction check failed: ${c.name}`);
});

test('M0 package is isolated from runtime, precache and staged web root', () => {
  const sw = readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.equal(sw.includes('athlete-os-0.43.0'), false, 'M0 docs must not enter sw.js precache');
  const jsFiles = walk(path.join(ROOT, 'js'), (file) => file.endsWith('.js'));
  for (const file of jsFiles) {
    assert.equal(readFileSync(file, 'utf8').includes('athlete-os-0.43.0'), false, `${path.relative(ROOT, file)} references M0 docs`);
  }
  for (const name of ['index.html', 'package.json', 'manifest.json']) {
    assert.equal(readFileSync(path.join(ROOT, name), 'utf8').includes('athlete-os-0.43.0'), false, `${name} references M0 docs`);
  }
  const stage = mkdtempSync(path.join(ROOT, '..', '.tmp-athlete-os-stage-'));
  try {
    stageWebRoot(stage);
    const staged = walk(stage);
    assert.equal(staged.some((f) => f.includes('athlete-os-0.43.0') || f.includes(`${path.sep}docs${path.sep}`)), false, 'M0 docs leaked into staged web root');
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
});

test('M0 docs flag owner decisions and do not claim production implementation', () => {
  const decisions = readFileSync(path.join(DESIGN, '18-risks-and-owner-decisions.md'), 'utf8');
  for (const id of ['D1', 'D2', 'D3', 'D5', 'D7', 'D10', 'D11', 'D12', 'D13', 'D14', 'D16', 'D20']) {
    assert.ok(decisions.includes(id), `decision register missing ${id}`);
  }
  const acceptance = readFileSync(path.join(DESIGN, '17-acceptance-criteria-and-verification-strategy.md'), 'utf8');
  assert.match(acceptance, /Proposed/);
  assert.match(acceptance, /none/i);
  assert.match(acceptance, /93\/93/);
  assert.match(acceptance, /399 renders/);
  const research = readFileSync(path.join(DESIGN, '03-competitive-research.md'), 'utf8');
  for (const source of ['OpenGym', 'Hevy', 'Strong', 'Liftosaur', 'Flex', 'Lyftr', 'MacroFactor', 'Cronometer', 'Garmin Connect', 'Intervals.icu', 'TrainingPeaks', 'Open Food Facts', 'USDA FoodData Central', 'AFCD', 'wger', 'FitTrackee', 'Mealie', 'Tandoor']) {
    assert.ok(research.includes(source), `research missing ${source}`);
  }
  assert.match(research, /ODbL|ODbl/);
  assert.match(research, /CC0/);
  assert.match(research, /CC BY-SA 3\.0 AU/);
});
