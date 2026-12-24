// @ts-check
// =============================================================================
// STUDIO 3.0 — committed visual evidence budget, generated-path exclusion and
// markdown link integrity check.
//
//   node scripts/studio3-evidence-check.mjs
//
// Checks the *tracked* tree (so the check works from a clean checkout and
// ignores locally regenerated exhaustive captures):
//   • total committed image evidence under docs/design/studio-3.0 ≤ 10 MiB;
//   • exhaustive generated capture paths are not tracked;
//   • local markdown links in Studio 3.0 docs and prototype README resolve;
//   • curated gallery manifest exists and its files match.
// =============================================================================
import { execFileSync } from 'node:child_process';
import { existsSync, statSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STUDIO = 'docs/design/studio-3.0';
const BUDGET = 10 * 1024 * 1024; // 10 MiB combined committed Studio 3.0 visual evidence
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif']);
const EXHAUSTIVE_PREFIXES = [
  `${STUDIO}/screenshots/`,
  `${STUDIO}/contact-sheets/`,
  `${STUDIO}/phase-b/screenshots/`,
  `${STUDIO}/phase-b/contact-sheets/`,
  `${STUDIO}/phase-b.1/screenshots/`,
  `${STUDIO}/phase-b.1/sheets/`,
];
const failures = [];

let tracked = [];
try {
  tracked = [...new Set(execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', STUDIO, 'prototype/studio3/README.md', 'scripts/studio3-capture.mjs', 'scripts/studio3p-capture.mjs', 'scripts/studio3p1-capture.mjs', 'scripts/studio3-gallery.mjs'], { cwd: ROOT, encoding: 'utf8' })
    .split('\0').filter(Boolean))];
} catch {
  // Non-git checkout fallback: walk Studio directory (excludes untracked state by convention only).
  const walk = (rel) => {
    for (const entry of readdirSync(path.join(ROOT, rel), { withFileTypes: true })) {
      const child = `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(child); else tracked.push(child);
    }
  };
  walk(STUDIO);
}

// 1. Exhaustive generated capture paths excluded
const leaked = tracked.filter((f) => EXHAUSTIVE_PREFIXES.some((p) => f.startsWith(p)));
if (leaked.length) failures.push(`${leaked.length} exhaustive generated capture file(s) tracked (should be gitignored + archived): ${leaked.slice(0, 4).join(', ')}`);

// 2. Budget of committed image evidence in the Studio 3.0 design directory
const studioTracked = tracked.filter((f) => f.startsWith(`${STUDIO}/`));
const images = studioTracked.filter((f) => IMAGE_EXT.has(path.extname(f).toLowerCase()));
let bytes = 0;
for (const f of images) {
  const abs = path.join(ROOT, f);
  if (!existsSync(abs)) { failures.push(`tracked image missing from working tree: ${f}`); continue; }
  bytes += statSync(abs).size;
}
const mib = bytes / 1024 / 1024;
if (bytes > BUDGET) failures.push(`committed Studio 3.0 visual evidence ${mib.toFixed(2)} MiB exceeds budget ${(BUDGET / 1024 / 1024).toFixed(0)} MiB`);

// 3. Curated gallery manifest integrity
try {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, STUDIO, 'gallery/manifest.json'), 'utf8'));
  if (!Array.isArray(manifest.images) || manifest.images.length === 0) failures.push('gallery manifest has no images');
  for (const img of manifest.images || []) {
    if (!img.file || !existsSync(path.join(ROOT, img.file))) failures.push(`gallery manifest file missing: ${img.file}`);
    else if (statSync(path.join(ROOT, img.file)).size !== img.bytes) failures.push(`gallery manifest byte mismatch: ${img.file}`);
  }
  if (manifest.totalBytes !== (manifest.images || []).reduce((s, x) => s + (x.bytes || 0), 0)) failures.push('gallery manifest totalBytes does not match image sum');
  const galleryOnDisk = studioTracked.filter((f) => f.startsWith(`${STUDIO}/gallery/`) && IMAGE_EXT.has(path.extname(f).toLowerCase()));
  const listed = new Set((manifest.images || []).map((x) => x.file));
  for (const f of galleryOnDisk) if (!listed.has(f)) failures.push(`gallery image not listed in manifest: ${f}`);
} catch (e) {
  failures.push(`gallery manifest missing/invalid: ${e instanceof Error ? e.message : String(e)}`);
}

// 4. Local markdown link check across Studio 3.0 docs + prototype README
const mdFiles = tracked.filter((f) => f.endsWith('.md') && (f.startsWith(`${STUDIO}/`) || f === 'prototype/studio3/README.md'));
let linkCount = 0;
for (const file of mdFiles) {
  const abs = path.join(ROOT, file);
  if (!existsSync(abs)) continue;
  const text = readFileSync(abs, 'utf8');
  const re = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let m;
  while ((m = re.exec(text))) {
    const raw = m[1].replace(/^<|>$/g, '');
    if (/^(https?:|mailto:|tel:|#)/i.test(raw)) continue;
    const target = raw.split('#')[0].split('?')[0];
    if (!target) continue;
    let decoded = target;
    try { decoded = decodeURIComponent(target); } catch { /* keep raw */ }
    const resolved = path.resolve(path.dirname(abs), decoded);
    linkCount += 1;
    if (!existsSync(resolved)) failures.push(`broken link in ${file}: ${raw}`);
  }
}

console.log(`Studio 3.0 evidence check: ${images.length} committed image(s) · ${mib.toFixed(2)} MiB / 10.00 MiB budget · ${mdFiles.length} markdown file(s) · ${linkCount} local link(s) checked.`);
if (failures.length) {
  console.error(`Studio 3.0 evidence check FAILED (${failures.length}):`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exitCode = 1;
} else {
  console.log('Studio 3.0 evidence check PASSED (budget, generated-path exclusion, gallery manifest and links).');
}
