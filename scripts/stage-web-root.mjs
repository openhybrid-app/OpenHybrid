// =============================================================================
// STAGE PRODUCTION WEB ROOT
// -----------------------------------------------------------------------------
// The ONLY things that belong in the shipped PWA / Android APK assets. The
// Cloudflare Workers build and the Android release copy from this allowlist so
// the build can never again ship internal audits, progress notes, SQL admin
// scripts, repo docs, test fixtures, or dev config.
//
//   node scripts/stage-web-root.mjs <destDir>
//
// Enforced by tests/web_root_allowlist.test.js.
// =============================================================================
import { cpSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');

// Explicit production allowlist. Files first, then directories (copied whole).
export const WEB_ROOT_ALLOWLIST = [
  'index.html',
  'manifest.json',
  'sw.js',
  '_headers',
  '_redirects',
  'robots.txt',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  // Tab / home-screen icons, all rendered from assets/brand/icon.svg. They are
  // browser-chrome assets, not app assets, so they are staged but NOT added to
  // the service-worker precache: `cache.addAll` is atomic, and a missing chrome
  // file would otherwise reject the whole install.
  'favicon.ico',
  'favicon.svg',
  'favicon-32.png',
  'apple-touch-icon.png',
  '.nojekyll',
  // These notices are required by the service worker and by the in-app licences.
  'NOTICE.md',
  'LICENSES',
  'css',
  'js',
  // Exercise demonstration stills live here. The staging allowlist is what the
  // PWA and APK actually ship, so a file that exists in the repo but not here
  // 404s in production even though it works on a local dev server.
  'assets',
];

// Things that must NEVER be present in the staged root even if a stray copy
// tried to include them (assertion targets for the test).
export const WEB_ROOT_FORBIDDEN = [
  'docs', 'scripts', 'tests', 'android', '.git', '.github',
  'node_modules', 'package.json', 'package-lock.json', 'jsconfig.json',
  'PROGRESS.md', 'PRODUCT_PROGRESS.md', 'CLAUDE.md',
];

export function stageWebRoot(destDir) {
  const dest = resolve(destDir);
  if (existsSync(dest)) rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  for (const entry of WEB_ROOT_ALLOWLIST) {
    const src = join(ROOT, entry);
    if (!existsSync(src)) continue; // .nojekyll may be absent locally
    const target = join(dest, entry);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(src, target, { recursive: true });
  }
  // TypeScript ambient declarations are development-only; the runtime is plain
  // ES modules and should never ship the declaration file to the PWA/APK.
  rmSync(join(dest, 'js/types.d.ts'), { force: true });
  return dest;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dest = process.argv[2];
  if (!dest) { console.error('usage: node scripts/stage-web-root.mjs <destDir>'); process.exit(1); }
  stageWebRoot(dest);
  console.log(`Staged production web root → ${dest}`);
}
