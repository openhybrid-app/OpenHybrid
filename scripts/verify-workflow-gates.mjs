import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');

function jobBlock(source, name) {
  const lines = source.split(/\r?\n/);
  const start = lines.findIndex((line) => line === `  ${name}:`);
  if (start < 0) return '';
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index++) {
    if (/^  [A-Za-z0-9_-]+:\s*$/.test(lines[index])) { end = index; break; }
  }
  return lines.slice(start, end).join('\n');
}

function requireText(errors, source, pattern, message) {
  if (!pattern.test(source)) errors.push(message);
}

function requireFragment(errors, source, fragment, message) {
  if (!source.replace(/\s+/g, ' ').includes(fragment)) errors.push(message);
}

function stepBlock(source, name) {
  const lines = source.split(/\r?\n/);
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const start = lines.findIndex((line) => new RegExp(`^\\s+- name:\\s*${escaped}\\s*$`).test(line));
  if (start < 0) return '';
  const indent = (lines[start].match(/^\s*/) || [''])[0].length;
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.trim()) continue;
    const currentIndent = (line.match(/^\s*/) || [''])[0].length;
    if (currentIndent < indent) { end = index; break; }
    if (currentIndent === indent && /^\s*- /.test(line)) { end = index; break; }
  }
  return lines.slice(start, end).join('\n');
}

export function validateWorkflowSources({ verify, release, codeql, packageJson }) {
  const errors = [];
  let pkg = {};
  try { pkg = JSON.parse(packageJson); }
  catch { errors.push('package.json must remain valid JSON'); }
  const verifyScript = pkg.scripts?.verify || '';
  const browserScript = pkg.scripts?.['browser:verify'] || '';
  const reportScript = pkg.scripts?.['browser:reports'] || '';
  for (const required of ['privacy:check', 'typecheck', 'version:check', 'build-id:check', 'precache:check', 'workflow:check', 'npm test', 'smoke']) {
    if (!verifyScript.includes(required)) errors.push(`npm run verify must include ${required}`);
  }
  if (!browserScript.includes('scripts/run-browser-checks.mjs')) {
    errors.push('browser:verify must run the required browser-check runner');
  }
  if (!reportScript.includes('scripts/verify-browser-shard-reports.mjs')) {
    errors.push('browser:reports must run the shard-report verifier');
  }
  if (!pkg.devDependencies?.playwright || /^[~^]/.test(pkg.devDependencies.playwright)) {
    errors.push('Playwright must be an exact pinned dev dependency');
  }
  requireText(errors, verify, /^\s+workflow_call:\s*$/m, 'verify.yml must be reusable via workflow_call');
  requireText(errors, verify, /^\s+pull_request:\s*$/m, 'verify.yml must run on pull requests');
  requireText(errors, verify, /^\s+workflow_dispatch:\s*$/m, 'verify.yml must remain manually runnable');

  // The PR run is the ONE authoritative full verification. A branch push must
  // not start a second full suite, and a newer push must cancel the superseded
  // PR run so a stale run cannot remain the latest evidence.
  const onBlock = /^on:\n([\s\S]*?)\npermissions:/m.exec(verify)?.[1] || '';
  if (/^\s+push:/m.test(onBlock)) {
    errors.push('verify.yml must not run the full suite on branch pushes; the exact-head PR run is authoritative');
  }
  requireText(errors, verify, /^concurrency:\n\s+group:\s*\$\{\{\s*github\.workflow\s*\}\}-\$\{\{\s*github\.event\.pull_request\.number \|\| github\.run_id\s*\}\}/m,
    'verify.yml must group pull requests by number and non-PR runs by run id');
  requireText(errors, verify, /cancel-in-progress:\s*\$\{\{\s*github\.event_name == 'pull_request'\s*\}\}/,
    'verify.yml must cancel superseded pull-request runs only');

  // Documentation-only classification is advisory and fail-closed. The
  // aggregate job recomputes it independently.
  const classify = jobBlock(verify, 'classify');
  requireText(errors, classify, /if:\s*github\.event_name == 'pull_request'/,
    'the classifier must run only for pull requests');
  requireText(errors, classify, /fetch-depth:\s*0/, 'the classifier must fetch the exact PR history');
  requireText(errors, classify, /scripts\/classify-changes\.mjs/,
    'the classifier must use the canonical change-classification script');
  requireText(errors, classify, /docs_only=\$\{?docs_only\}?/, 'the classifier must expose docs_only');

  // The privacy audit is independent of the docs-only classification. It runs
  // on every PR and on release verification, auditing all commit/tree/tag
  // metadata, messages, generated files and screenshot metadata.
  const privacy = jobBlock(verify, 'privacy');
  requireText(errors, privacy, /name:\s*Privacy audit\s*$/m, 'verify.yml must define the Privacy audit job');
  requireText(errors, privacy, /fetch-depth:\s*0/, 'the privacy audit must fetch full history');
  requireText(errors, privacy, /fetch-tags:\s*true/, 'the privacy audit must fetch annotated tags');
  requireText(errors, privacy, /scripts\/privacy-check\.mjs/, 'the privacy audit must run the repository privacy checker');
  requireText(errors, privacy, /PRIVACY_BASE_SHA:\s*\$\{\{\s*github\.event\.pull_request\.base\.sha\s*\}\}/,
    'the privacy audit must use the exact PR base');
  requireText(errors, privacy, /PRIVACY_HEAD_SHA:\s*\$\{\{\s*github\.event\.pull_request\.head\.sha\s*\}\}/,
    'the privacy audit must use the exact PR head');
  requireText(errors, privacy, /PRIVACY_TAG_REF:/, 'the privacy audit must audit release tag metadata');

  // Static verification runs once, without Chromium. It must keep every JS gate
  // `npm run verify` owns, including type, precache, workflow and unit tests.
  const webStatic = jobBlock(verify, 'web-static');
  requireText(errors, webStatic, /run:\s*npm ci\b/, 'static verification must install the lockfile with npm ci');
  requireText(errors, webStatic, /run:\s*npm run verify\b/, 'static verification must run the full JS verification');
  requireText(errors, webStatic, /scripts\/check-version-bump\.mjs/, 'static verification must enforce the public version bump for production PR changes');
  requireText(errors, webStatic, /BASE_SHA:\s*\$\{\{\s*github\.event\.pull_request\.base\.sha\s*\}\}/,
    'the version bump gate must compare against the exact PR base');
  requireText(errors, webStatic, /HEAD_SHA:\s*\$\{\{\s*github\.event\.pull_request\.head\.sha\s*\}\}/,
    'the version bump gate must compare the exact PR head');
  requireText(errors, webStatic, /fetch-depth:\s*0/, 'static verification must fetch the PR base commit for the version bump gate');

  // Browser checks run as three duration-balanced shards, each with its own
  // Chromium install, retry policy and machine-readable report.
  const browser = jobBlock(verify, 'browser');
  requireText(errors, browser, /fail-fast:\s*false/, 'browser matrix must not cancel the other shards');
  requireText(errors, browser, /shard:\s*\[1,\s*2,\s*3\]/, 'browser checks must run on three shards');
  requireText(errors, browser, /run:\s*npm ci\b/, 'browser shards must install the lockfile with npm ci');
  requireText(errors, browser, /npx playwright install --with-deps chromium/, 'browser shards must install Chromium');
  requireText(errors, browser, /npm run browser:verify -- --shard=/, 'browser shards must run the required real-browser suite');
  requireText(errors, browser, /--report=/, 'browser shards must write a verifiable report');
  requireText(errors, browser, /actions\/upload-artifact@/, 'browser shards must upload their report');
  requireText(errors, browser, /name:\s*browser-report-\$\{\{\s*github\.run_id\s*\}\}-\$\{\{\s*github\.run_attempt\s*\}\}/,
    'browser report artifacts must be scoped to run id and attempt');
  requireText(errors, browser, /browser-reports\/shard-\$\{SHARD\}-attempt-\$\{RUN_ATTEMPT\}\.json/,
    'browser reports must use an attempt-scoped filename');
  const browserSuccess = stepBlock(browser, 'Upload successful shard report');
  requireText(errors, browserSuccess, /if:\s*success\(\)/, 'browser shards must upload their successful report');
  requireText(errors, browserSuccess, /actions\/upload-artifact@/, 'successful browser reports must use upload-artifact');
  requireText(errors, browserSuccess, /name:\s*browser-report-\$\{\{\s*github\.run_id\s*\}\}-\$\{\{\s*github\.run_attempt\s*\}\}-\$\{\{\s*matrix\.shard\s*\}\}/,
    'successful browser reports must be scoped to run id and attempt');
  requireText(errors, browserSuccess, /path:\s*browser-reports\/shard-\$\{\{\s*matrix\.shard\s*\}\}-attempt-\$\{\{\s*github\.run_attempt\s*\}\}\.json/,
    'successful browser reports must use an attempt-scoped filename');
  requireText(errors, browserSuccess, /retention-days:\s*1\s*\n\s+if-no-files-found:\s*error/,
    'browser shard reports must retain successful runs for 1 day');

  const browserFailure = stepBlock(browser, 'Upload failed shard report');
  requireText(errors, browserFailure, /if:\s*failure\(\)/, 'browser shards must upload their failed report for diagnostics');
  requireText(errors, browserFailure, /actions\/upload-artifact@/, 'failed browser reports must use upload-artifact');
  requireText(errors, browserFailure, /name:\s*browser-report-\$\{\{\s*github\.run_id\s*\}\}-\$\{\{\s*github\.run_attempt\s*\}\}-\$\{\{\s*matrix\.shard\s*\}\}/,
    'failed browser reports must be scoped to run id and attempt');
  requireText(errors, browserFailure, /path:\s*browser-reports\/shard-\$\{\{\s*matrix\.shard\s*\}\}-attempt-\$\{\{\s*github\.run_attempt\s*\}\}\.json/,
    'failed browser reports must use an attempt-scoped filename');
  requireText(errors, browserFailure, /retention-days:\s*3\s*\n\s+if-no-files-found:\s*error/,
    'browser shard reports must retain failed runs for 3 days');

  // Browser and Android are skipped ONLY for a successfully classified
  // documentation-only PR. Any other state, including a failed classifier,
  // runs the full suite.
  const browserCondition = /if:\s*always\(\)\s*&&\s*\(needs\.classify\.result != 'success' \|\| needs\.classify\.outputs\.docs_only != 'true'\)/;
  requireText(errors, browser, /needs:\s*\[classify\]/, 'browser checks must depend on the classifier');
  requireText(errors, browser, browserCondition, 'browser checks must run unless the PR is proven docs-only');
  requireText(errors, browser, /OPENHYBRID_PR_HEAD_SHA:/, 'browser reports must carry the PR head SHA');
  const android = jobBlock(verify, 'android');
  requireText(errors, android, /needs:\s*\[classify\]/, 'Android verification must depend on the classifier');
  requireText(errors, android, browserCondition, 'Android verification must run unless the PR is proven docs-only');
  requireText(errors, android, /run:\s*npm ci\b/, 'Android verification must install locked web dependencies');
  requireText(errors, android, /testDebugUnitTest/, 'Android verification must run JVM tests');
  requireText(errors, android, /lintDebug/, 'Android verification must run lint');
  requireText(errors, android, /assembleDebug/, 'Android verification must assemble a debug APK');
  const androidStage = stepBlock(android, 'Stage failed Android diagnostics');
  requireText(errors, androidStage, /id:\s*stage_android_diagnostics\b/, 'Android verification must expose the diagnostic staging outcome');
  requireText(errors, androidStage, /if:\s*failure\(\)/, 'Android verification must stage failure diagnostics only');
  requireText(errors, androidStage, /sanitize\(\)/, 'Android failure diagnostics must sanitize runner paths before upload');
  requireText(errors, androidStage, /s#\/home\/runner#<runner>#g/, 'Android failure diagnostics must remove runner home paths');
  requireText(errors, androidStage, /\$\{GITHUB_WORKSPACE\}/, 'Android failure diagnostics must remove workspace paths');
  requireText(errors, androidStage, /sanitize \/tmp\/openhybrid-verify-build\.log "\$DIAG_DIR\/gradle\.log"/,
    'Android failure logs must be sanitized before staging');
  requireText(errors, androidStage, /sanitize "\$report" "\$DIAG_DIR\/lint\/\$\(basename "\$report"\)"/,
    'Android lint reports must be sanitized before staging');
  requireText(errors, androidStage, /sanitize "\$report" "\$DIAG_DIR\/test-results\/\$\(basename "\$report"\)"/,
    'Android test reports must be sanitized before staging');
  requireText(errors, androidStage, /no Android diagnostic files were staged/, 'Android verification must fail closed when no diagnostics exist');
  const androidPrivacyAudit = stepBlock(android, 'Privacy audit failed Android diagnostics');
  requireText(errors, androidPrivacyAudit, /id:\s*privacy_audit_android_diagnostics\b/, 'Android verification must expose the diagnostic privacy-audit outcome');
  requireText(errors, androidPrivacyAudit, /if:\s*failure\(\)\s*&&\s*steps\.stage_android_diagnostics\.outcome == 'success'/,
    'Android diagnostic privacy audit must require successful staging');
  requireText(errors, androidPrivacyAudit, /DIAG_DIR:\s*\$\{\{\s*runner\.temp\s*\}\}\/android-diagnostics/,
    'Android diagnostic privacy audit must use the staged diagnostic directory');
  requireText(errors, androidPrivacyAudit, /node scripts\/privacy-check\.mjs --artifact "\$DIAG_DIR"/,
    'Android failure diagnostics must pass the publication privacy audit before upload');
  const androidDiagnostics = stepBlock(android, 'Upload failed Android diagnostics');
  requireText(errors, androidDiagnostics, /if:\s*failure\(\)\s*&&\s*steps\.stage_android_diagnostics\.outcome == 'success'\s*&&\s*steps\.privacy_audit_android_diagnostics\.outcome == 'success'/,
    'Android verification must upload temporary failure diagnostics only after staging and privacy audit succeed');
  requireText(errors, androidDiagnostics, /actions\/upload-artifact@/, 'Android verification diagnostics must use upload-artifact');
  requireText(errors, androidDiagnostics, /name:\s*android-verification-\$\{\{\s*github\.run_id\s*\}\}-\$\{\{\s*github\.run_attempt\s*\}\}/,
    'Android verification diagnostics must be scoped to run id and attempt');
  requireText(errors, androidDiagnostics, /path:\s*\$\{\{\s*runner\.temp\s*\}\}\/android-diagnostics\s*\n/,
    'Android verification must upload only the staged diagnostic bundle');
  if (/\/tmp\/openhybrid\/|\/app-debug\.apk|testDebugUnitTest|lint-results/.test(androidDiagnostics)) {
    errors.push('Android verification diagnostics must upload only the staged, audited bundle');
  }
  requireText(errors, androidDiagnostics, /retention-days:\s*3\s*\n\s+if-no-files-found:\s*error/,
    'Android verification diagnostics must be retained for 3 days');

  // ONE authoritative aggregate. It recomputes the classification, applies the
  // fail-closed policy and validates every browser report on a full run.
  const required = jobBlock(verify, 'required');
  requireText(errors, required, /name:\s*Required verification\s*$/m, 'the aggregate job must be named Required verification');
  requireText(errors, required, /if:\s*always\(\)\s*\n\s*needs:\s*\[classify,\s*privacy,\s*web-static,\s*browser,\s*android\]/,
    'the aggregate must run even when a dependency fails and include every suite');
  requireText(errors, required, /fetch-depth:\s*0/, 'the aggregate must recompute the classification from full history');
  requireText(errors, required, /actions\/download-artifact@/, 'the aggregate job must download every shard report');
  requireText(errors, required, browserCondition, 'the aggregate must not require report artifacts for a proven docs-only run');
  requireText(errors, required, /scripts\/verify-required-results\.mjs/,
    'the aggregate must run the fail-closed required-results policy');
  for (const result of ['CLASSIFY_RESULT', 'PRIVACY_RESULT', 'STATIC_RESULT', 'BROWSER_RESULT', 'ANDROID_RESULT']) {
    requireText(errors, required, new RegExp(`${result}:`), `the aggregate must consume ${result}`);
  }
  requireText(errors, required, /PR_HEAD_SHA:/, 'the aggregate must bind the result to the exact PR head');
  requireText(errors, required, /browser-reports\/shard-\*-attempt-\*\.json/,
    'the aggregate must read every attempt-scoped shard report');

  // Milestone release: tag/manual only, no automatic main build, no shared
  // concurrency group (a pending run can be replaced), a fail-closed guard and
  // an atomic GitHub Release with checksums and the exact source commit.
  const releaseOn = /^on:\n([\s\S]*?)\npermissions:/m.exec(release)?.[1] || '';
  if (/^\s+push:\n\s+branches:\s*\[main\]/m.test(releaseOn)) {
    errors.push('the signed release must not build on every main merge');
  }
  requireText(errors, releaseOn, /^\s+push:\n\s+tags:\s*\['v\*\.\*\.\*'\]/m,
    'the signed release must run for vMAJOR.MINOR.PATCH tags');
  requireText(errors, releaseOn, /^\s+workflow_dispatch:\s*$/m,
    'the signed release must remain manually dispatchable on a tag');
  if (/^concurrency:/m.test(release)) {
    errors.push('the release workflow must not share a concurrency group; a pending authorised run can be replaced');
  }
  requireText(errors, release, /^permissions:\n(?:.|\n)*?contents:\s*write/m,
    'the release needs contents: write to publish a GitHub Release');

  const guard = jobBlock(release, 'guard');
  requireText(errors, guard, /REF_TYPE:\s*\$\{\{\s*github\.ref_type\s*\}\}/, 'the guard must require a tag ref or the main build-only path');
  requireText(errors, guard, /mode:\s*\$\{\{\s*steps\.guard\.outputs\.mode\s*\}\}/, 'the guard must expose the tag/main mode');
  requireText(errors, guard, /scripts\/release-version\.mjs --main-build/, 'build-only main must use the main-build version mode');
  requireText(errors, guard, /build-only main must be the current main tip/, 'build-only main must build the current main tip');
  requireText(errors, guard, /git cat-file -t/, 'the guard must require an annotated tag');
  requireText(errors, guard, /merge-base --is-ancestor HEAD origin\/main/, 'the guard must require a main commit');
  requireText(errors, guard, /gh release view/, 'the guard must refuse an existing release');
  requireText(errors, guard, /scripts\/release-version\.mjs/, 'the guard must use the milestone version script');
  requireText(errors, guard, /scripts\/version\.mjs --check/, 'the release guard must verify the public version source mirrors stay synced');
  requireText(errors, guard, /tag \$TAG has no release notes/, 'the guard must require concise user-facing release notes in the annotated tag');
  requireText(errors, guard, /OPENHYBRID_PUBLIC_RELEASE_ENABLED/, 'publication must fail closed unless the repository publication variable is enabled');
  requireText(errors, guard, /public GitHub Release publication is disabled/, 'the guard must explain the disabled publication state');
  requireText(errors, guard, /scripts\/privacy-check\.mjs --tag/, 'the guard must audit annotated tag metadata and messages');
  requireText(errors, guard, /--release-notes/, 'the guard must audit tag release notes');

  const releaseVerify = jobBlock(release, 'verify');
  const build = jobBlock(release, 'build');
  requireText(errors, releaseVerify, /uses:\s*\.\/\s*\.github\/workflows\/verify\.yml|uses:\s*\.\/\.github\/workflows\/verify\.yml/,
    'Release must call required verification');
  requireText(errors, releaseVerify, /needs:\s*guard/, 'release verification must gate on the milestone guard');
  requireText(errors, build, /needs:\s*\[guard,\s*verify\]/, 'Signed release build must depend on the guard and verification');
  requireText(errors, build, /VERSION_NAME:\s*\$\{\{\s*needs\.guard\.outputs\.version_name\s*\}\}/,
    'the build must use the guard versionName');
  requireText(errors, build, /VERSION_CODE:\s*\$\{\{\s*needs\.guard\.outputs\.version_code\s*\}\}/,
    'the build must use the guard versionCode');
  requireText(errors, build, /sha256sum "\$apk_name" > "SHA256SUMS\.txt"/,
    'release assets must include a SHA-256 checksum for the signed APK');
  requireText(errors, build, /apk_name="OpenHybrid-\$VERSION_NAME\.apk"/,
    'public APK asset must use the OpenHybrid-<version>.apk name');
  if (/aab_name=|cp android\/app\/build\/outputs\/bundle\/release\/app-release\.aab "\$dest|sha256sum "\$apk_name" "\$aab_name"/.test(build)) {
    errors.push('release assets must publish only the APK and checksums; the AAB must stay private');
  }
  requireText(errors, build, /gh release create/, 'the release must publish a GitHub Release');
  if (/gh release create[\s\S]*?OpenHybrid-\$VERSION_NAME\.aab/.test(build)) {
    errors.push('GitHub Releases must publish only the signed universal APK and checksums, never the AAB');
  }
  requireText(errors, build, /gh release create "\$TAG" \\\n\s+--repo "\$GITHUB_REPOSITORY"/,
    'release creation must pass the repository explicitly so it works from the staged asset directory');
  requireText(errors, build, /--verify-tag/, 'release creation must verify the tag');
  requireText(errors, build, /--title "\$RELEASE_TITLE"/,
    'release creation must use the owner-facing release title from the annotated tag');
  if (/--clobber/.test(build)) errors.push('release creation must never overwrite an existing release');
  requireText(errors, build, /Source commit/, 'release notes must name the exact source commit');
  requireText(errors, build, /raw_notes=\$\(git -C "\$GITHUB_WORKSPACE" for-each-ref/,
    'release notes must read the annotated tag from the repository even after staging assets');
  requireText(errors, build, /assembleRelease bundleRelease/, 'Signed release must build the APK and AAB');
  requireText(errors, build, /--aab android\/app\/build\/outputs\/bundle\/release\/app-release\.aab/,
    'the release must still verify the signed AAB internally for store-preparation safeguards');
  requireText(errors, build, /OPENHYBRID_GARMIN_PERSONAL:\s*'true'/,
    'public release build must explicitly select the Garmin Personal API bridge');
  requireText(errors, build, /-Popenhybrid\.garminPersonal=true assembleRelease bundleRelease/,
    'public release build must compile with Garmin Personal API enabled');
  requireText(errors, build, /--require-garmin-personal/,
    'public release verification must fail closed unless the Garmin bridge is compiled into the APK');

  // Review corrections: build-only manual runs, fixed artifact identity,
  // pre-publication revalidation and pre-1.0.0 GitHub pre-releases.
  requireText(errors, releaseOn, /publish:\s*\n\s+description:.*build artifacts only/s,
    'the manual release must support a signed build-only mode');
  requireText(errors, guard, /prerelease:\s*\$\{\{\s*steps\.meta\.outputs\.prerelease\s*\}\}/,
    'the guard must expose the pre-release flag');
  requireText(errors, guard, /publish:\s*\$\{\{\s*steps\.meta\.outputs\.publish\s*\}\}/,
    'the guard must expose the publish decision');
  requireText(errors, guard, /tag_object:\s*\$\{\{\s*steps\.meta\.outputs\.tag_object\s*\}\}/,
    'the guard must capture the annotated tag object identity');
  requireText(errors, build, /scripts\/verify-android-release\.mjs/,
    'the release must verify application ID, version metadata and signing certificates');
  requireText(errors, build, /scripts\/privacy-check\.mjs.*--artifact/s,
    'the release must audit publication artifacts before upload/publication');
  requireText(errors, build, /scripts\/privacy-check\.mjs --tag "\$TAG" --release-notes/,
    'publication must revalidate tag and release-note privacy immediately before release creation');
  requireText(errors, build, /--bundletool/, 'the release must validate the AAB manifest with bundletool');
  requireText(errors, build, /bundletool-all-\$\{version\}\.jar/,
    'the release must download the trusted bundletool');
  requireText(errors, build, /sha256sum --check/, 'the bundletool download must be checksum-verified');
  requireText(errors, build, /refs\/openhybrid\/release-lock/,
    'publication must acquire the repository-wide release lock');
  requireText(errors, build, /trap cleanup EXIT/, 'the release lock must be cleaned up on exit');
  requireText(errors, build, /gh api -X POST/, 'the release lock must be created atomically');
  requireText(errors, build, /git -C "\$GITHUB_WORKSPACE" push origin --delete "\$lock_ref"/,
    'the release lock must be deleted from the repository even after staging assets');
  requireText(errors, build, /git fetch --force --no-tags origin "refs\/tags\/\$TAG:refs\/tags\/\$TAG"/,
    'the release must revalidate tag identity immediately before publication');
  requireText(errors, build, /git rev-parse "refs\/tags\/\$TAG"\)/,
    'the release must re-read the annotated tag object before publication');
  requireText(errors, build, /\$TAG_OBJECT/,
    'the release must compare the annotated tag object, not only its commit');
  requireText(errors, build, /node scripts\/release-version\.mjs "\$TAG"/,
    'the release must revalidate version ordering immediately before publication');
  const publishStep = stepBlock(build, 'Publish GitHub Release');
  requireText(errors, publishStep, /id:\s*publish_release\b/,
    'publication must expose the publish_release step outcome');
  requireText(errors, publishStep, /if:\s*needs\.guard\.outputs\.publish == 'true'/,
    'publication must be conditional on the authorised publish decision');
  requireText(errors, publishStep, /gh release create/,
    'the publish_release step must own the actual GitHub Release creation');
  requireText(errors, build, /--prerelease/, 'pre-1.0.0 milestones must be published as pre-releases');
  requireText(errors, build, /publish=false/, 'a build-only run must state that no release was published');
  requireText(errors, build, /not private distribution/,
    'build-only artifacts must be documented as a non-private distribution channel');
  const candidateUpload = stepBlock(build, 'Upload candidate release assets');
  requireText(errors, candidateUpload, /if:\s*needs\.guard\.outputs\.publish != 'true'/, 'release candidate artifacts must upload only for build-only runs');
  requireText(errors, candidateUpload, /actions\/upload-artifact@/, 'release candidate artifacts must use upload-artifact');
  requireText(errors, candidateUpload, /name:\s*openhybrid-\$\{\{\s*needs\.guard\.outputs\.version_name\s*\}\}-\$\{\{\s*github\.run_id\s*\}\}/,
    'release candidate artifacts must use the candidate artifact name');
  requireText(errors, candidateUpload, /retention-days:\s*7\s*\n\s+if-no-files-found:\s*error/, 'release candidate artifacts must be retained for 7 days');

  for (const [stepName, id, message] of [
    ['Decode signing keystore', 'decode_keystore', 'signing keystore decoding must expose its outcome'],
    ['Build signed release bundle + APK', 'build_signed', 'signed build must expose its outcome'],
    ['Install trusted bundletool', 'install_bundletool', 'trusted bundletool installation must expose its outcome'],
    ['Verify signed artifacts and fixed identity', 'verify_signed', 'signing and integrity verification must expose its outcome'],
    ['Prepare release assets and checksums', 'prepare_release', 'asset preparation must expose its outcome'],
    ['Privacy audit publication artifacts', 'privacy_audit_release', 'artifact privacy audit must expose its outcome'],
  ]) {
    requireText(errors, stepBlock(build, stepName), new RegExp(`id:\\s*${id}\\b`), message);
  }
  requireText(errors, stepBlock(build, 'Verify signed artifacts and fixed identity'), /scripts\/verify-android-release\.mjs/,
    'signed artifact verification must own signing and integrity checks');
  requireText(errors, stepBlock(build, 'Privacy audit publication artifacts'), /scripts\/privacy-check\.mjs[\s\S]*--artifact "\$RUNNER_TEMP\/release-assets"/,
    'the publication artifact privacy audit must own the artifact check');

  const recoveryUpload = stepBlock(build, 'Upload failed release recovery assets');
  requireText(errors, recoveryUpload, /if:\s*>-?\s*\n\s*\$\{\{/, 'failed publication recovery must use a fail-closed explicit condition');
  requireText(errors, recoveryUpload, /actions\/upload-artifact@/, 'failed publication recovery must use upload-artifact');
  for (const [fragment, message] of [
    ["needs.guard.result == 'success'", 'recovery upload requires a successful milestone guard'],
    ["needs.verify.result == 'success'", 'recovery upload requires successful required verification'],
    ["needs.guard.outputs.publish == 'true'", 'recovery upload requires an authorised publishing run'],
    ["needs.guard.outputs.mode == 'tag'", 'recovery upload requires authorised tag mode'],
    ["steps.decode_keystore.outcome == 'success'", 'recovery upload requires successful signing keystore decoding'],
    ["steps.build_signed.outcome == 'success'", 'recovery upload requires successful signed build'],
    ["steps.install_bundletool.outcome == 'success'", 'recovery upload requires successful trusted bundletool installation'],
    ["steps.verify_signed.outcome == 'success'", 'recovery upload requires successful signing and integrity verification'],
    ["steps.prepare_release.outcome == 'success'", 'recovery upload requires successful asset preparation'],
    ["steps.privacy_audit_release.outcome == 'success'", 'recovery upload requires successful artifact privacy audit'],
    ["steps.publish_release.outcome == 'failure'", 'recovery upload requires actual publication failure'],
  ]) requireFragment(errors, recoveryUpload, fragment, message);
  // Failed-publication recovery runs only after the actual publish step fails.
  // Include failure() + !cancelled() explicitly: GitHub otherwise applies an
  // implicit success() status check to `if` conditions that omit a status-check
  // function, which would prevent this recovery step from ever running.
  const recoveryConditionMatch = /if:\s*>-?\s*\n\s*\$\{\{([\s\S]*?)\}\}/.exec(recoveryUpload);
  const recoveryCondition = recoveryConditionMatch ? recoveryConditionMatch[1].replace(/\s+/g, ' ').trim() : '';
  if (!recoveryCondition) {
    errors.push('failed publication recovery must use a fail-closed explicit condition');
  } else {
    if (!recoveryCondition.startsWith('failure() && !cancelled() && ')) {
      errors.push('failed publication recovery must begin with the failure() && !cancelled() status-check override');
    }
    if (/\|\||\balways\(\)|\bsuccess\(\)/.test(recoveryCondition)) {
      errors.push('recovery upload condition must be a fail-closed conjunction of explicit outcomes');
    }
  }
  const recoveryPathsMatch = /path:\s*\|\s*\n([\s\S]*?)\n\s+retention-days:/.exec(recoveryUpload);
  const recoveryPaths = recoveryPathsMatch ? recoveryPathsMatch[1].split('\n').map((line) => line.trim()).filter(Boolean) : [];
  const approvedRecoveryPaths = [
    '${{ runner.temp }}/release-assets/OpenHybrid-${{ needs.guard.outputs.version_name }}.apk',
    '${{ runner.temp }}/release-assets/SHA256SUMS.txt',
  ];
  if (JSON.stringify(recoveryPaths) !== JSON.stringify(approvedRecoveryPaths)) {
    errors.push('recovery artifact must include only the explicitly approved public APK and checksums');
  }
  requireText(errors, recoveryUpload, /retention-days:\s*7\s*\n\s+if-no-files-found:\s*error/,
    'failed publication recovery assets must be retained for 7 days');

  // Security scan reports and release artifacts must follow the short-lived
  // retention policy; long-lived deliverables belong in GitHub Releases.
  requireText(errors, codeql, /name:\s*Semgrep security scan/, 'Semgrep security scanning must remain required');
  const semgrepSuccess = stepBlock(codeql, 'Save successful scan report');
  requireText(errors, semgrepSuccess, /if:\s*success\(\)/, 'Semgrep reports must upload successful scans');
  requireText(errors, semgrepSuccess, /name:\s*semgrep-security-scan/, 'Semgrep successful reports must keep the report artifact name');
  requireText(errors, semgrepSuccess, /retention-days:\s*1\s*\n\s+if-no-files-found:\s*warn/, 'Semgrep reports must retain successful scans for 1 day');
  const semgrepFailure = stepBlock(codeql, 'Save failed scan report');
  requireText(errors, semgrepFailure, /if:\s*failure\(\)/, 'Semgrep reports must upload failed scans for diagnostics');
  requireText(errors, semgrepFailure, /name:\s*semgrep-security-scan/, 'Semgrep failed reports must keep the report artifact name');
  requireText(errors, semgrepFailure, /retention-days:\s*3\s*\n\s+if-no-files-found:\s*warn/, 'Semgrep reports must retain failed scans for 3 days');
  for (const [label, source] of [['verify', verify], ['release', release], ['codeql', codeql]]) {
    if (/retention-days:\s*(?:30|60|90)\b/.test(source)) {
      errors.push(`${label} workflow artifact retention must follow the short-lived retention policy`);
    }
  }

  return errors;
}

export function loadWorkflowSources(root = ROOT) {
  const workflowDir = resolve(root, '.github/workflows');
  for (const retired of ['test.yml', 'android.yml', 'pages.yml']) {
    if (existsSync(resolve(workflowDir, retired))) {
      throw new Error(`${retired} must be retired; verify.yml owns required checks and Cloudflare Workers owns production`);
    }
  }
  return {
    verify: readFileSync(resolve(workflowDir, 'verify.yml'), 'utf8'),
    release: readFileSync(resolve(workflowDir, 'release-aab.yml'), 'utf8'),
    codeql: readFileSync(resolve(workflowDir, 'codeql.yml'), 'utf8'),
    packageJson: readFileSync(resolve(root, 'package.json'), 'utf8'),
  };
}

function main() {
  const errors = validateWorkflowSources(loadWorkflowSources());
  if (errors.length) {
    console.error('Workflow gate verification failed:\n- ' + errors.join('\n- '));
    process.exit(1);
  }
  console.log('Workflow gates verified: one exact-head PR run, fail-closed docs-only classification, all browser shards, Android and signed releases require verification.');
}

if (import.meta.url === `file://${process.argv[1]}`) main();
