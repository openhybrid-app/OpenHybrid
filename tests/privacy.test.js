// =============================================================================
// PRIVACY REGRESSION GUARD
//
// The repository is public and agent-maintained. These checks keep personal
// home paths, signing-certificate subject details, machine-local author
// addresses and private credential material out of the current tree. They are
// deliberately generic: no personal name, username, email address, locality or
// device model is written into this file.
//
// Historical Git revisions are not rewritten by this test; see the privacy
// handover note for that separate decision.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function trackedFiles() {
  const out = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  return out.split('\0').filter(Boolean);
}

function readText(file) {
  let buffer;
  try { buffer = readFileSync(path.join(ROOT, file)); } catch { return null; }
  if (buffer.includes(0)) return null; // binary asset
  if (buffer.length > 2 * 1024 * 1024) return null;
  return buffer.toString('utf8');
}

const RULES = [
  {
    name: 'absolute personal home path',
    re: /\/Users\/[A-Za-z0-9._-]+\//,
  },
  {
    name: 'absolute Windows personal home path',
    re: /[A-Za-z]:\\Users\\[A-Za-z0-9._-]+\\/,
  },
  {
    name: 'signing certificate subject DN',
    re: new RegExp([
      'CN=[^,\\n)]{2,},', '\\s*OU=[^,\\n)]{2,},', '\\s*O=[^,\\n)]{2,},',
      '\\s*L=[^,\\n)]{2,},', '\\s*ST=[^,\\n)]{2,},', '\\s*C=[A-Z]{2}',
    ].join('')),
  },
  {
    name: 'machine-local email address',
    re: /@[A-Za-z0-9.-]+\.local\b/,
  },
  {
    name: 'private key block',
    re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  },
  {
    name: 'high-confidence cloud token',
    re: /\b(?:ghp_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16})\b/,
  },
];

test('current tracked contents contain no personal paths, certificate subjects or credentials', () => {
  const failures = [];
  for (const file of trackedFiles()) {
    const text = readText(file);
    if (text == null) continue;
    const lines = text.split('\n');
    for (const rule of RULES) {
      for (let index = 0; index < lines.length; index += 1) {
        if (rule.re.test(lines[index])) {
          // Report the location and rule only; never echo the sensitive value.
          failures.push(`${file}:${index + 1} [${rule.name}]`);
          break;
        }
      }
    }
  }
  assert.deepEqual(failures, [], `privacy-sensitive content in tracked files:\n${failures.join('\n')}`);
});

test('the README names the project contributors and keeps the source offer', () => {
  const readme = readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.match(readme, /Copyright \(C\) 2026 the openHybrid contributors\./);
  assert.match(readme, /https:\/\/github\.com\/openhybrid-app\/OpenHybrid/);
  assert.match(readme, /AGPL-3\.0-only/);
});

test('fresh public identity carries the new project certificate and Android applicationId', () => {
  const release = readFileSync(path.join(ROOT, 'scripts/lib/release-version.mjs'), 'utf8');
  assert.match(release, /48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7/);
  assert.match(release, /app\.openhybrid\.android/);
  const gradle = readFileSync(path.join(ROOT, 'android/app/build.gradle.kts'), 'utf8');
  assert.match(gradle, /namespace = "app\.openhybrid\.android"/);
  assert.match(gradle, /applicationId = "app\.openhybrid\.android"/);
});

test('synthetic fixtures use a neutral place name for the sample trail run', () => {
  const fixture = readFileSync(path.join(ROOT, 'scripts/lib/ux-redesign-fixture.mjs'), 'utf8');
  assert.match(fixture, /Riverside Trail Run/);
  assert.doesNotMatch(fixture, /Lane\s+Cove/i);
});
