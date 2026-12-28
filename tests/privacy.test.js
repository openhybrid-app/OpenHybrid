// =============================================================================
// PRIVACY REGRESSION GUARD
//
// Generic scanner rules and current-tree checks. No personal identifier is
// embedded in this file or in scanner rules; fixtures are synthetic.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  collectPersonalTokens,
  filenameFindings,
  isAllowedPublicationIdentity,
  isApprovedProjectIdentity,
  isGitHubNoreplyEmail,
  scanPathBuffer,
  scanRepository,
  scanText,
  validatePublicationIdentity,
} from '../scripts/lib/privacy-scan.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SLASH = String.fromCharCode(47);
const BACKSLASH = String.fromCharCode(92);
const rulesFor = (text, options = {}) => scanText(text, options).map((finding) => finding.rule);

function makePngWithText(text) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const type = Buffer.from('tEXt');
  const data = Buffer.concat([Buffer.from('Note\0'), Buffer.from(text)]);
  const header = Buffer.alloc(4);
  header.writeUInt32BE(data.length, 0);
  return Buffer.concat([sig, header, type, data, Buffer.alloc(4)]);
}

function makeStoredZip(entries) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, text] of entries) {
    const nameBuf = Buffer.from(name);
    const data = Buffer.from(text);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt32LE(data.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    local.push(localHeader, nameBuf, data);
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt32LE(data.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt32LE(offset, 42);
    central.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + data.length;
  }
  const centralDir = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, centralDir, eocd]);
}

test('current tracked and untracked non-ignored tree is privacy-clean', () => {
  const tokens = collectPersonalTokens(ROOT, { includeEnvironment: true });
  const findings = scanRepository(ROOT, { includeUntracked: true, personalTokens: tokens });
  const formatted = findings.map((finding) => `${finding.file}${finding.line ? `:${finding.line}` : ''} [${finding.rule}]`);
  assert.deepEqual(formatted, [], `privacy-sensitive content in current tree:\n${formatted.join('\n')}`);
});

test('text scanner rejects synthetic personal paths, workspace paths, emails, credentials and identifiers', () => {
  const fakeHome = [SLASH, 'Users', 'synthetic-person', 'project', 'file.txt'].join(SLASH);
  const fakeLinuxHome = `file://${[SLASH, 'home', 'synthetic-person', 'project'].join(SLASH)}`;
  const fakeWinHome = `C:${BACKSLASH}Users${BACKSLASH}synthetic-person${BACKSLASH}project`;
  const fakeTemp = [SLASH, 'private', 'var', 'folders', 'synthetic', 'tmp', 'work'].join(SLASH);
  const fakeWorkspace = ['..', ['openHybrid', 'synthetic'].join('-'), 'file.js'].join(SLASH);
  const fakePrivateKey = ['-----BEGIN', 'PRIVATE', 'KEY-----'].join(' ');
  const fakeToken = ['ghp_', 'A'.repeat(40)].join('');
  const fakePassword = ['storePassword = "', 'synthetic-value', '"'].join('');
  const fakeEmail = ['synthetic.person', 'gmail.com'].join('@');
  const cases = [
    ['personal-home-path', fakeHome],
    ['personal-home-path', fakeLinuxHome],
    ['windows-personal-home-path', fakeWinHome],
    ['local-temp-absolute-path', fakeTemp],
    ['private-workspace-path', fakeWorkspace],
    ['private-key-material', fakePrivateKey],
    ['high-confidence-token', fakeToken],
    ['keystore-password-literal', fakePassword],
    ['personal-email-address', fakeEmail],
    ['personal-identifier', 'Synthetic private token'],
  ];
  for (const [rule, text] of cases) {
    const options = rule === 'personal-identifier' ? { personalTokens: ['synthetic private token'] } : {};
    assert.ok(rulesFor(text, options).includes(rule), rule);
  }
  assert.deepEqual(rulesFor('Plain docs with contact@openhybrid.app and a@b.com.'), []);
});

test('generic executor account words do not hide specific identifiers, emails or home paths', () => {
  const role = ['ag', 'ent'].join('');
  const exactName = 'synthetic-' + role + '-identifier';
  assert.deepEqual(rulesFor('Coding ' + role + ' instructions', { personalTokens: [role] }), []);
  assert.ok(rulesFor(exactName, { personalTokens: [exactName] }).includes('personal-identifier'));
  assert.ok(rulesFor(role + '@' + 'synthetic.invalid-domain.test.au').includes('personal-email-address'));
  assert.ok(rulesFor([SLASH, 'home', role, 'work'].join(SLASH)).includes('personal-home-path'));
  assert.equal(isAllowedPublicationIdentity({ name: role, email: role + '@synthetic.invalid-domain.test.au' }), false);
});

test('findings never echo matched sensitive values', () => {
  const fakeHome = [SLASH, 'Users', 'synthetic-person', 'project', 'secret-note.txt'].join(SLASH);
  const findings = [
    ...scanText(fakeHome, { personalTokens: ['synthetic-person'] }),
    ...filenameFindings(['release', ['signing', 'jks'].join('.')].join(SLASH)),
  ];
  const serialized = JSON.stringify(findings);
  assert.ok(findings.length > 0);
  assert.equal(serialized.includes('synthetic-person'), false);
  assert.equal(serialized.includes('secret-note'), false);
});

test('PNG metadata is rejected and metadata payload is scanned without echo', () => {
  const fakeHome = [SLASH, 'Users', 'synthetic-person', 'project', 'shot.png'].join(SLASH);
  const png = makePngWithText(fakeHome);
  const findings = scanPathBuffer(png, 'shot.png');
  assert.ok(findings.some((finding) => finding.rule === 'png-text-metadata'));
  assert.ok(findings.some((finding) => finding.rule === 'png-metadata-personal-home-path'));
  assert.equal(JSON.stringify(findings).includes('synthetic-person'), false);
});

test('ZIP/APK publication artifacts inspect entry names, text contents and PNG metadata', () => {
  const fakeHome = [SLASH, 'Users', 'synthetic-person', 'project', 'notes.txt'].join(SLASH);
  const zip = makeStoredZip([
    ['META-INF/notes.txt', `leak ${fakeHome}`],
    ['assets/shot.png', makePngWithText('metadata note')],
  ]);
  const findings = scanPathBuffer(zip, 'OpenHybrid-test.apk');
  assert.ok(findings.some((finding) => finding.rule === 'personal-home-path' && finding.entry === 'META-INF/notes.txt'));
  assert.ok(findings.some((finding) => finding.rule === 'png-text-metadata' && finding.entry === 'assets/shot.png'));
  assert.equal(JSON.stringify(findings).includes('synthetic-person'), false);
});

test('publication identity accepts project, automation and third-party GitHub noreply attribution', () => {
  assert.equal(isApprovedProjectIdentity({ name: 'OpenHybrid', email: 'noreply@openhybrid.app' }), true);
  assert.equal(isAllowedPublicationIdentity({ name: 'OpenHybrid', email: 'noreply@openhybrid.app' }), true);
  assert.equal(isAllowedPublicationIdentity({ name: 'GitHub', email: 'noreply@github.com' }), true);
  const syntheticNoreply = ['12345+third-party-contributor', 'users.noreply.github.com'].join('@');
  const syntheticPrivate = ['synthetic.person', 'gmail.com'].join('@');
  assert.equal(isAllowedPublicationIdentity({ name: 'dependabot[bot]', email: '49699333+dependabot[bot]@users.noreply.github.com' }), true);
  assert.equal(isGitHubNoreplyEmail(syntheticNoreply), true);
  assert.equal(isAllowedPublicationIdentity({ name: 'Third Party Contributor', email: syntheticNoreply }), true);
  assert.equal(isAllowedPublicationIdentity({ name: 'Private Mail', email: syntheticPrivate }), false);
  const rejected = validatePublicationIdentity(
    { name: 'Synthetic Tagger', email: ['synthetic', 'example.invalid'].join('@') }, 'tagger', { personalTokens: [] },
  );
  assert.ok(rejected.some((finding) => finding.rule === 'unapproved-tagger-identity'));
  assert.equal(JSON.stringify(rejected).includes('synthetic'), false);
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
