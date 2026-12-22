// =============================================================================
// OPEN-SOURCE LICENCE RATCHET
//
// Changing the licence is a deliberate product decision, not an incidental
// edit. These checks keep the repository from drifting back to "all rights
// reserved" or shipping without the AGPL source offer that network users are
// entitled to.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => readFileSync(path.join(ROOT, name), 'utf8');

test('LICENSE is the verbatim GNU AGPL v3 text', () => {
  const license = read('LICENSE');
  assert.match(license, /GNU AFFERO GENERAL PUBLIC LICENSE/);
  assert.match(license, /Version 3, 19 November 2007/);
  assert.match(license, /https:\/\/www\.gnu\.org\/licenses\//);
  assert.doesNotMatch(license, /All rights reserved/i);
});

test('package metadata declares AGPL-3.0-only', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.license, 'AGPL-3.0-only');
});

test('README carries the AGPL grant and the corresponding-source link', () => {
  const readme = read('README.md');
  assert.match(readme, /GNU Affero General Public License/);
  assert.match(readme, /AGPL-3\.0-only/);
  assert.match(readme, /https:\/\/github\.com\/openhybrid-app\/OpenHybrid/);
  assert.doesNotMatch(readme, /All rights reserved/i);
  assert.match(readme, /Copyright \(C\) 2026 the openHybrid contributors\./, 'the README copyright must name the openHybrid contributors');
  assert.doesNotMatch(readme, /\bCN=[^)]+, OU=/i, 'the README must not publish personal certificate subject details');
});

test('third-party notices cover every vendored runtime component', () => {
  const notice = read('NOTICE.md');
  for (const item of ['Leaflet', 'fit-file-parser', 'buffer']) {
    assert.ok(notice.includes(item), `NOTICE.md must mention ${item}`);
  }
});

test('NOTICE carries the Apache-2.0 body-map attribution and licence copy', () => {
  const notice = read('NOTICE.md');
  assert.match(notice, /Body Muscles/);
  assert.match(notice, /Ivan Vulović/);
  // Upstream ships a NOTICE file; Apache-2.0 §4(d) wants its attribution text,
  // not a paraphrase.
  assert.match(notice, /This product includes software developed by Ivan Vulović\./);
  assert.match(notice, /https:\/\/github\.com\/vulovix\/body-muscles/);
  assert.match(notice, /Apache License, Version 2\.0/);
  const license = read('LICENSES/Apache-2.0.txt');
  assert.match(license, /Apache License/);
  assert.match(license, /Version 2\.0/);
});

test('the notices ship with the PWA and the APK', () => {
  const sw = read('sw.js');
  for (const asset of ['./NOTICE.md', './LICENSES/Apache-2.0.txt']) {
    assert.ok(sw.includes(asset), `sw.js must precache ${asset}`);
  }
  const gradle = read('android/app/build.gradle.kts');
  assert.match(gradle, /include\("NOTICE\.md"\)/);
  assert.match(gradle, /include\("LICENSES\/\*\*"\)/);
});

test('Settings exposes the AGPL source link for network users', () => {
  const support = read('js/support.js');
  const renderer = read('js/settings/render.js');
  assert.match(support, /https:\/\/github\.com\/openhybrid-app\/OpenHybrid/);
  assert.match(support, /GitHub · AGPL-3\.0/);
  assert.match(renderer, /Licences/);
  assert.match(renderer, /renderSupportLinksGroup/);
});



test('NOTICE retains the attribution and states that the old exercise photos are retired', () => {
  const notice = read('NOTICE.md');
  assert.match(notice, /Free Exercise DB/);
  assert.match(notice, /Unlicense/);
  assert.match(notice, /no\s+longer shipped/);
  assert.doesNotMatch(read('sw.js'), /\.\/assets\/exercises\//);
});

test('outward-facing docs do not describe a crash reporter, backend or account system', () => {
  for (const name of ['README.md', 'SECURITY.md', 'docs/store-listing.md', 'docs/legal/terms-of-service.md', 'docs/legal/privacy-policy.md']) {
    const text = read(name);
    assert.doesNotMatch(text, /scrubbed crash report/i, `${name} must not claim crash reporting`);
    assert.doesNotMatch(text, /Sentry|SENTRY_/i, `${name} must not mention Sentry`);
  }
  assert.doesNotMatch(read('SECURITY.md'), /Supabase|supabase\//, 'SECURITY.md must not scope a backend that does not exist');
  const terms = read('docs/legal/terms-of-service.md');
  assert.doesNotMatch(terms, /You must provide a valid email to create an account|optionally sync across devices/i);
});

test('a local Android build stages every precached asset and keeps the boot receiver internal', () => {
  const gradle = read('android/app/build.gradle.kts');
  for (const item of ['assets/**', 'icon-192.png', 'icon-maskable-512.png', 'NOTICE.md', 'LICENSES/**']) {
    assert.ok(gradle.includes(item), `copyWebAssets must include ${item}`);
  }
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /<receiver android:name="\.BootReceiver" android:exported="false">/);
});
