// ==========================================
// PRODUCTION WEB-ROOT ALLOWLIST TEST (tests/web_root_allowlist.test.js)
// ------------------------------------------
// Proves the staged production web root (what ships in the PWA + Android APK)
// contains the required runtime assets and NONE of the internal/dev files
// (audits, progress notes, SQL admin scripts, tests, docs, package/config).
// Run with `node --test`.
// ==========================================
import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { existsSync, rmSync, mkdtempSync, readdirSync, statSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { stageWebRoot, WEB_ROOT_FORBIDDEN } from '../scripts/stage-web-root.mjs';

const dest = mkdtempSync(join(tmpdir(), 'openhybrid-webroot-'));
stageWebRoot(dest);
after(() => { try { rmSync(dest, { recursive: true, force: true }); } catch { /* ignore */ } });

test('required runtime assets are staged', () => {
  for (const f of ['index.html', 'manifest.json', 'sw.js', 'css', 'css/demo.css', 'js', 'js/demo/isolation.js',
    'js/demo/dataset.js', 'js/demo/seed.js', 'js/demo/ui.js', 'js/app.js', 'js/vendor/leaflet/leaflet.js',
    // Tab/home-screen icons and the crawler files declared by index.html. A file
    // that is in the repo but not here 404s in production while a dev server
    // looks fine.
    'robots.txt', 'favicon.ico', 'favicon.svg', 'favicon-32.png', 'apple-touch-icon.png',
    'assets/brand/og-image.png', 'NOTICE.md', 'LICENSES/Apache-2.0.txt']) {
    assert.ok(existsSync(join(dest, f)), `missing required asset in web root: ${f}`);
  }
});

test('the retired exercise-photo bundle is not staged', () => {
  assert.ok(!existsSync(join(dest, 'assets/exercises')));
});

test('no internal / dev / sensitive files leak into the shipped root', () => {
  for (const f of WEB_ROOT_FORBIDDEN) {
    assert.ok(!existsSync(join(dest, f)), `forbidden file present in shipped web root: ${f}`);
  }
  assert.equal(existsSync(join(dest, 'js/types.d.ts')), false, 'dev-only lib types must not ship');
});

test('Cloudflare uses only the staged web root for production and previews', () => {
  const config = JSON.parse(readFileSync(new URL('../wrangler.json', import.meta.url), 'utf8'));
  assert.equal(config.name, 'openhybrid');
  assert.equal(config.assets.directory, './_site');
  assert.equal(config.build.command, 'node scripts/stage-web-root.mjs _site');
  assert.deepEqual(config.previews, {});
  assert.ok(!existsSync(join(dest, 'wrangler.json')));
});

test('no markdown or SQL files anywhere in the staged root', () => {
  // Walk the staged tree and assert nothing sensitive slipped in via a subdir.
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else assert.ok(p === join(dest, 'NOTICE.md') || !/\.(md|sql)$/i.test(name), `sensitive file in shipped root: ${p}`);
    }
  };
  walk(dest);
});


test('production response headers enforce frame-ancestors and the CSP at the edge', () => {
  const headers = readFileSync(join(dest, '_headers'), 'utf8');
  assert.match(headers, /Content-Security-Policy:.*frame-ancestors 'none'/);
  assert.match(headers, /Content-Security-Policy:.*script-src 'self'/);
  assert.match(headers, /X-Frame-Options: DENY/);
  assert.match(headers, /X-Content-Type-Options: nosniff/);
});

test('the shareable /demo URL rewrites to the app shell and trailing slash normalises', () => {
  const redirects = readFileSync(join(dest, '_redirects'), 'utf8');
  assert.match(redirects, /^\/demo \/ 200$/m);
  assert.match(redirects, /^\/demo\/ \/demo 301$/m);
  // Frame-ancestors is now delivered by HTTP headers (a meta frame-ancestors
  // directive is ignored by browsers and logs a console error).
  const html = readFileSync(join(dest, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /frame-ancestors/);
});
