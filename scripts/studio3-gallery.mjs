// @ts-check
// =============================================================================
// STUDIO 3.0 — curated visual review gallery builder
//
//   node scripts/studio3-gallery.mjs
//
// Rebuilds the committed, optimised review gallery under
// docs/design/studio-3.0/gallery/ from locally regenerated capture directories.
// Keeps the entire committed Studio 3.0 visual evidence budget under 10 MiB.
// Exhaustive captures stay untracked/gitignored and are archived separately.
// =============================================================================
import { createServer } from 'node:http';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveChromium } from './browser-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs/design/studio-3.0');
const GALLERY = path.join(DOCS, 'gallery');
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname === '/__blank') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>gallery</title>'); return; }
    const rel = decodeURIComponent(url.pathname).replace(/^\//, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(`${ROOT}${path.sep}`)) throw new Error('unsafe');
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('missing'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`;
const { chromium, executablePath } = await resolveChromium({ required: true });
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 400, height: 300 }, reducedMotion: 'reduce' });

/** @type {Array<{ src: string, dst: string, maxWidth: number, quality: number, label: string }>} */
const jobs = [];
const phaseA = [
  ['all-screens-dark-390x844.jpg', 1100, 76], ['all-screens-light-390x844.jpg', 1100, 76],
  ['all-screens-dark-1440x900.jpg', 1100, 76], ['all-screens-light-1440x900.jpg', 1100, 76],
];
for (const [file, maxWidth, quality] of phaseA) jobs.push({ src: `contact-sheets/${file}`, dst: `phase-a/${file}`, maxWidth, quality, label: 'Phase A concept comparison' });
const phaseB = [
  ['compare-dark-390x844.jpg', 1000, 76], ['compare-light-390x844.jpg', 1000, 76],
  ['extended-teal-dark.jpg', 1100, 76], ['extended-teal-light.jpg', 1100, 76],
];
for (const [file, maxWidth, quality] of phaseB) jobs.push({ src: `phase-b/contact-sheets/${file}`, dst: `phase-b/${file}`, maxWidth, quality, label: 'Phase B consolidated B+' });
const b1Dir = path.join(DOCS, 'phase-b.1/sheets');
let b1Files = [];
try { b1Files = (await readdir(b1Dir)).filter((f) => f.endsWith('.jpg')).sort(); } catch { /* reported below */ }
for (const file of b1Files) jobs.push({ src: `phase-b.1/sheets/${file}`, dst: `phase-b.1/${file}`, maxWidth: 1100, quality: 78, label: 'Phase B.1 review sheet' });

const manifest = { generator: 'scripts/studio3-gallery.mjs', generated: '2026-12-25', budgetBytes: 10 * 1024 * 1024, images: [] };
await page.goto(`${BASE}/__blank`, { waitUntil: 'load' });
for (const job of jobs) {
  let info;
  try { info = await stat(path.join(DOCS, job.src)); } catch { info = null; }
  if (!info) { console.warn(`skip missing source ${job.src} (run the phase capture script first)`); continue; }
  const outAbs = path.join(GALLERY, job.dst);
  await mkdir(path.dirname(outAbs), { recursive: true });
  const encoded = await page.evaluate(async ({ url, maxWidth, quality }) => {
    const img = new Image(); img.src = url; await img.decode();
    const scale = Math.min(1, maxWidth / img.naturalWidth);
    const w = Math.max(1, Math.round(img.naturalWidth * scale)); const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', quality));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { base64: btoa(s), width: w, height: h, srcWidth: img.naturalWidth, srcHeight: img.naturalHeight };
  }, { url: `${BASE}/docs/design/studio-3.0/${job.src}`, maxWidth: job.maxWidth, quality: job.quality });
  const bytes = Buffer.from(encoded.base64, 'base64');
  await writeFile(outAbs, bytes);
  manifest.images.push({ file: `docs/design/studio-3.0/gallery/${job.dst}`, source: `docs/design/studio-3.0/${job.src}`, label: job.label, width: encoded.width, height: encoded.height, sourceWidth: encoded.srcWidth, sourceHeight: encoded.srcHeight, bytes: bytes.length, format: 'jpeg', quality: job.quality });
  console.log(`  ${job.dst} ${Math.round(bytes.length / 1024)} KB (${encoded.width}×${encoded.height})`);
}
const total = manifest.images.reduce((sum, x) => sum + x.bytes, 0);
manifest.totalBytes = total;
manifest.totalMiB = Number((total / 1024 / 1024).toFixed(2));
manifest.count = manifest.images.length;
await writeFile(path.join(GALLERY, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
// Phase B.1 curated manifest points to retained gallery, preserving archive note.
await writeFile(path.join(DOCS, 'phase-b.1/evidence/manifest.json'), JSON.stringify({
  phase: 'Studio 3.0 Phase B.1', generated: '2026-12-25',
  note: 'Curated review gallery retained in-repo; exhaustive screenshots/sheets were archived outside Git before evidence remediation (see EVIDENCE_REMEDIATION.md).',
  exhaustiveOriginal: { screenshots: 132, sheets: 16, bytes: 17110000, archived: true },
  galleryManifest: 'docs/design/studio-3.0/gallery/manifest.json',
  images: manifest.images.filter((x) => x.file.includes('/phase-b.1/')),
  totalBytes: manifest.images.filter((x) => x.file.includes('/phase-b.1/')).reduce((s, x) => s + x.bytes, 0),
}, null, 2) + '\n');
console.log(`Gallery: ${manifest.count} images, ${(total / 1024 / 1024).toFixed(2)} MiB`);
await browser.close();
server.close();
