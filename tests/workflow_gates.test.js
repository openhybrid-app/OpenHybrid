import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import {
  loadWorkflowSources,
  validateWorkflowSources,
} from '../scripts/verify-workflow-gates.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sources = loadWorkflowSources();

test('actual publication workflows satisfy every required gate', () => {
  assert.deepEqual(validateWorkflowSources(sources), []);
});

test('GitHub Pages deployment is retired; Cloudflare Workers owns production', () => {
  assert.equal(existsSync(path.join(ROOT, '.github/workflows/pages.yml')), false,
    'pages.yml must not run a second full verification + deploy on every main merge');
  assert.match(readFileSync(path.join(ROOT, 'scripts/verify-workflow-gates.mjs'), 'utf8'), /pages\.yml/,
    'the workflow gate must keep the retirement explicit');
});

test('failure injection: a static web verification failure cannot be removed silently', () => {
  const broken = { ...sources, verify: sources.verify.replace('run: npm run verify', 'run: echo bypassed') };
  assert.match(validateWorkflowSources(broken).join('\n'), /full JS verification/);
});

test('failure injection: npm verify cannot drop a required JS gate', () => {
  const pkg = JSON.parse(sources.packageJson);
  for (const gate of ['privacy:check', 'typecheck', 'version:check', 'build-id:check', 'precache:check', 'workflow:check', 'npm test', 'smoke']) {
    const brokenPackage = structuredClone(pkg);
    brokenPackage.scripts.verify = brokenPackage.scripts.verify.replace(gate, 'removed');
    const broken = { ...sources, packageJson: JSON.stringify(brokenPackage) };
    assert.notDeepEqual(validateWorkflowSources(broken), [], gate);
  }
});

test('failure injection: a skipped browser installation/report/check is rejected', () => {
  const noBrowser = { ...sources, verify: sources.verify
    .replace('run: npx playwright install --with-deps chromium', 'run: echo skipped')
    .replace('run: npm run browser:verify', 'run: echo skipped') };
  assert.match(validateWorkflowSources(noBrowser).join('\n'), /Chromium/);
  assert.match(validateWorkflowSources(noBrowser).join('\n'), /real-browser/);

  const noReport = { ...sources, verify: sources.verify.replace('--report=browser-reports', '--verbose') };
  assert.match(validateWorkflowSources(noReport).join('\n'), /verifiable report/);

  const noAttempt = { ...sources, verify: sources.verify
    .replaceAll('browser-report-${{ github.run_id }}-${{ github.run_attempt }}-${{ matrix.shard }}', 'browser-report-${{ matrix.shard }}')
    .replaceAll('shard-${SHARD}-attempt-${RUN_ATTEMPT}.json', 'shard-${SHARD}.json') };
  assert.match(validateWorkflowSources(noAttempt).join('\n'), /run id and attempt/);
  assert.match(validateWorkflowSources(noAttempt).join('\n'), /attempt-scoped filename/);
});

test('failure injection: the production public-version bump gate is required on PRs', () => {
  const noGate = { ...sources, verify: sources.verify.replace('node scripts/check-version-bump.mjs "$BASE_SHA" "$HEAD_SHA"', 'echo skipped') };
  assert.match(validateWorkflowSources(noGate).join('\n'), /public version bump/);

  const noBase = { ...sources, verify: sources.verify.replaceAll(
    '          BASE_SHA: ${{ github.event.pull_request.base.sha }}\n',
    '',
  ) };
  assert.match(validateWorkflowSources(noBase).join('\n'), /exact PR base/);
  const noHead = { ...sources, verify: sources.verify.replaceAll(
    '          HEAD_SHA: ${{ github.event.pull_request.head.sha }}\n',
    '',
  ) };
  assert.match(validateWorkflowSources(noHead).join('\n'), /exact PR head/);

  const noHistory = { ...sources, verify: sources.verify.replace(
    '    timeout-minutes: 15\n    steps:\n      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7\n        with:\n          fetch-depth: 0',
    '    timeout-minutes: 15\n    steps:\n      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7',
  ) };
  assert.match(validateWorkflowSources(noHistory).join('\n'), /fetch the PR base commit/);
});

test('failure injection: duplicate branch verification or an uncancelled PR run is rejected', () => {
  const withPush = { ...sources, verify: sources.verify
    .replace('  pull_request:\n', '  pull_request:\n  push:\n    branches: [main]\n') };
  assert.match(validateWorkflowSources(withPush).join('\n'), /branch pushes/);

  const noCancel = { ...sources, verify: sources.verify
    .replace("  cancel-in-progress: ${{ github.event_name == 'pull_request' }}", '  cancel-in-progress: false') };
  assert.match(validateWorkflowSources(noCancel).join('\n'), /cancel superseded pull-request runs/);

  const oldGroup = { ...sources, verify: sources.verify
    .replace('github.event.pull_request.number || github.run_id', 'github.ref') };
  assert.match(validateWorkflowSources(oldGroup).join('\n'), /non-PR runs by run id/);
});

test('failure injection: the classifier and its docs-only conditions are required', () => {
  const noClassifier = { ...sources, verify: sources.verify
    .replace('node scripts/classify-changes.mjs', 'echo skipped') };
  assert.match(validateWorkflowSources(noClassifier).join('\n'), /canonical change-classification/);

  const noDocsCondition = { ...sources, verify: sources.verify
    .replace("if: always() && (needs.classify.result != 'success' || needs.classify.outputs.docs_only != 'true')", 'if: always()') };
  assert.match(validateWorkflowSources(noDocsCondition).join('\n'), /proven docs-only/);

  const noAndroidNeeds = { ...sources, verify: sources.verify
    .replace('  android:\n    name: Android verification\n    needs: [classify]', '  android:\n    name: Android verification') };
  assert.match(validateWorkflowSources(noAndroidNeeds).join('\n'), /Android verification must depend on the classifier/);
});

test('failure injection: the three-shard matrix and its aggregate gate are required', () => {
  const noShards = { ...sources, verify: sources.verify.replace('shard: [1, 2, 3]', 'shard: [1]') };
  assert.match(validateWorkflowSources(noShards).join('\n'), /three shards/);

  const noNeeds = { ...sources, verify: sources.verify
    .replace('needs: [classify, privacy, web-static, browser, android]', 'needs: [web-static, browser]') };
  assert.match(validateWorkflowSources(noNeeds).join('\n'), /include every suite/);

  const noAlways = { ...sources, verify: sources.verify
    .replace('    if: always()\n    needs: [classify, privacy, web-static, browser, android]', '    needs: [classify, privacy, web-static, browser, android]') };
  assert.match(validateWorkflowSources(noAlways).join('\n'), /even when a dependency fails/);

  const noPolicy = { ...sources, verify: sources.verify
    .replace('run: node scripts/verify-required-results.mjs', 'run: echo skipped') };
  assert.match(validateWorkflowSources(noPolicy).join('\n'), /fail-closed required-results policy/);

  const noPrHead = { ...sources, verify: sources.verify
    .replace('          PR_HEAD_SHA: ${{ github.event.pull_request.head.sha }}\n        run: node scripts/verify-required-results.mjs', '        run: node scripts/verify-required-results.mjs') };
  assert.match(validateWorkflowSources(noPrHead).join('\n'), /exact PR head/);
});

test('failure injection: the required PR privacy audit job and range cannot be removed', () => {
  const noJob = { ...sources, verify: sources.verify.replace('  privacy:\n', '  privacy-removed:\n') };
  assert.match(validateWorkflowSources(noJob).join('\n'), /Privacy audit job/);

  const noScript = { ...sources, verify: sources.verify.replace('run: node scripts/privacy-check.mjs', 'run: echo skipped') };
  assert.match(validateWorkflowSources(noScript).join('\n'), /repository privacy checker/);

  const noTags = { ...sources, verify: sources.verify.replace('fetch-tags: true\n', '') };
  assert.match(validateWorkflowSources(noTags).join('\n'), /fetch annotated tags/);

  const noBase = { ...sources, verify: sources.verify.replace(
    '          PRIVACY_BASE_SHA: ${{ github.event.pull_request.base.sha }}\n',
    '',
  ) };
  assert.match(validateWorkflowSources(noBase).join('\n'), /exact PR base/);

  const noHead = { ...sources, verify: sources.verify.replace(
    '          PRIVACY_HEAD_SHA: ${{ github.event.pull_request.head.sha }}\n',
    '',
  ) };
  assert.match(validateWorkflowSources(noHead).join('\n'), /exact PR head/);

  const noTagEnv = { ...sources, verify: sources.verify.replace(
    '          PRIVACY_TAG_REF: ${{ github.ref_type == \'tag\' && github.ref_name || \'\' }}\n',
    '',
  ) };
  assert.match(validateWorkflowSources(noTagEnv).join('\n'), /release tag metadata/);

  const noRequiredResult = { ...sources, verify: sources.verify.replace(
    '          PRIVACY_RESULT: ${{ needs.privacy.result }}\n',
    '',
  ) };
  assert.match(validateWorkflowSources(noRequiredResult).join('\n'), /PRIVACY_RESULT/);
});

test('failure injection: a missing Android test, lint, or APK task is rejected', () => {
  for (const task of ['testDebugUnitTest', 'lintDebug', 'assembleDebug']) {
    // The Android step repeats the task list for its transient-failure retry,
    // so strip every occurrence to prove the gate requires the command at all.
    const broken = { ...sources, verify: sources.verify.replaceAll(task, '') };
    assert.notDeepEqual(validateWorkflowSources(broken), [], task);
  }
});

test('failure injection: the milestone release cannot drop its guard, verification or tag checks', () => {
  const noNeeds = { ...sources, release: sources.release.replace('    needs: [guard, verify]', '    needs: [verify]') };
  assert.match(validateWorkflowSources(noNeeds).join('\n'), /guard and verification/);

  const noAncestry = { ...sources, release: sources.release.replace('git merge-base --is-ancestor HEAD origin/main', 'true') };
  assert.match(validateWorkflowSources(noAncestry).join('\n'), /main commit/);

  const noReleaseCheck = { ...sources, release: sources.release.replace('gh release view "$TAG" >/dev/null 2>&1', 'true') };
  assert.match(validateWorkflowSources(noReleaseCheck).join('\n'), /refuse an existing release/);

  const clobber = { ...sources, release: sources.release.replace('gh release create "$TAG" \\', 'gh release create "$TAG" --clobber \\') };
  assert.match(validateWorkflowSources(clobber).join('\n'), /never overwrite/);

  const noChecksums = { ...sources, release: sources.release.replace(
    'sha256sum "$apk_name" > "SHA256SUMS.txt"',
    'echo skipped',
  ) };
  assert.match(validateWorkflowSources(noChecksums).join('\n'), /SHA-256/);

  const noGarminFlag = { ...sources, release: sources.release.replace(
    '-Popenhybrid.garminPersonal=true assembleRelease bundleRelease',
    'assembleRelease bundleRelease',
  ) };
  assert.match(validateWorkflowSources(noGarminFlag).join('\n'), /Garmin Personal API/);

  const noGarminVerify = { ...sources, release: sources.release.replace(' --require-garmin-personal', '') };
  assert.match(validateWorkflowSources(noGarminVerify).join('\n'), /Garmin bridge is compiled/);

  const hiddenGarminEnv = { ...sources, release: sources.release.replace("          OPENHYBRID_GARMIN_PERSONAL: 'true'\n", '') };
  assert.match(validateWorkflowSources(hiddenGarminEnv).join('\n'), /explicitly select the Garmin Personal API bridge/);

  const oldAssetName = { ...sources, release: sources.release.replace('apk_name="OpenHybrid-$VERSION_NAME.apk"', 'apk_name="openhybrid-$VERSION_NAME.apk"') };
  assert.match(validateWorkflowSources(oldAssetName).join('\n'), /OpenHybrid-<version>\.apk/);

  const tagTitle = { ...sources, release: sources.release.replace('--title "$RELEASE_TITLE"', '--title "$TAG"') };
  assert.match(validateWorkflowSources(tagTitle).join('\n'), /owner-facing release title/);

  const cwdTagRead = { ...sources, release: sources.release.replace('raw_notes=$(git -C "$GITHUB_WORKSPACE" for-each-ref', 'raw_notes=$(git for-each-ref') };
  assert.match(validateWorkflowSources(cwdTagRead).join('\n'), /annotated tag from the repository/);

  const noVersionCode = { ...sources, release: sources.release.replaceAll('${{ needs.guard.outputs.version_code }}', '1') };
  assert.match(validateWorkflowSources(noVersionCode).join('\n'), /guard versionCode/);

  const noVersionCheck = { ...sources, release: sources.release.replace('          node scripts/version.mjs --check\n', '') };
  assert.match(validateWorkflowSources(noVersionCheck).join('\n'), /public version source mirrors/);

  const noReleaseNotesCheck = { ...sources, release: sources.release.replace('tag $TAG has no release notes', 'tag $TAG is ready') };
  assert.match(validateWorkflowSources(noReleaseNotesCheck).join('\n'), /user-facing release notes/);

  const noPublicationGate = { ...sources, release: sources.release.replaceAll('OPENHYBRID_PUBLIC_RELEASE_ENABLED', 'OPENHYBRID_PUBLICATION') };
  assert.match(validateWorkflowSources(noPublicationGate).join('\n'), /publication variable is enabled/);
});

test('failure injection: release publication cannot drop tag/release-note/artifact privacy audits', () => {
  const noGuardPrivacy = { ...sources, release: sources.release.replace(
    'node scripts/privacy-check.mjs --tag "$TAG" --release-notes "$RUNNER_TEMP/release-tag-notes.txt"',
    'echo skipped',
  ) };
  assert.match(validateWorkflowSources(noGuardPrivacy).join('\n'), /audit annotated tag metadata/);

  const noArtifactAudit = { ...sources, release: sources.release.replace(
    '            --artifact "$RUNNER_TEMP/release-assets"',
    '',
  ) };
  assert.match(validateWorkflowSources(noArtifactAudit).join('\n'), /audit publication artifacts/);

  const noPublishRevalidate = { ...sources, release: sources.release.replace(
    '          node scripts/privacy-check.mjs --tag "$TAG" --release-notes "$RUNNER_TEMP/release-assets/release-body.md"\n',
    '',
  ) };
  assert.match(validateWorkflowSources(noPublishRevalidate).join('\n'), /revalidate tag and release-note privacy/);
});

test('failure injection: the release cannot return to automatic main builds or a shared concurrency lock', () => {
  const mainPush = { ...sources, release: sources.release.replace("  push:\n    tags: ['v*.*.*']", "  push:\n    branches: [main]\n    tags: ['v*.*.*']") };
  assert.match(validateWorkflowSources(mainPush).join('\n'), /every main merge/);

  const withConcurrency = { ...sources, release: sources.release.replace('jobs:\n', 'concurrency:\n  group: release\njobs:\n') };
  assert.match(validateWorkflowSources(withConcurrency).join('\n'), /share a concurrency group/);
});


test('failure injection: build-only, identity, revalidation and pre-release controls are required', () => {
  const noPublishInput = { ...sources, release: sources.release.replace(
    "      publish:\n        description: 'Publish a GitHub Release (false = signed build artifacts only)'\n        required: false\n        type: boolean\n        default: false\n",
    '',
  ) };
  assert.match(validateWorkflowSources(noPublishInput).join('\n'), /build-only mode/);

  const noIdentity = { ...sources, release: sources.release.replace('node scripts/verify-android-release.mjs', 'echo skipped') };
  assert.match(validateWorkflowSources(noIdentity).join('\n'), /application ID, version metadata/);

  const noTagRevalidation = { ...sources, release: sources.release.replace('git fetch --force --no-tags origin "refs/tags/$TAG:refs/tags/$TAG"', 'true') };
  assert.match(validateWorkflowSources(noTagRevalidation).join('\n'), /tag identity/);

  const noVersionRevalidation = { ...sources, release: sources.release.replace('          node scripts/release-version.mjs "$TAG"\n', '          echo skipped\n') };
  assert.match(validateWorkflowSources(noVersionRevalidation).join('\n'), /version ordering/);

  const unconditionalPublish = { ...sources, release: sources.release.replace(
    "      - name: Publish GitHub Release\n        id: publish_release\n        if: needs.guard.outputs.publish == 'true'",
    '      - name: Publish GitHub Release\n        id: publish_release',
  ) };
  assert.match(validateWorkflowSources(unconditionalPublish).join('\n'), /authorised publish decision/);

  const noPrerelease = { ...sources, release: sources.release.replace('            args+=(--prerelease)', '            true') };
  assert.match(validateWorkflowSources(noPrerelease).join('\n'), /pre-releases/);

  const noBuildOnlyNotice = { ...sources, release: sources.release.replace('publish=false — signed APK and SHA256SUMS.txt', 'signed APK and SHA256SUMS.txt') };
  assert.match(validateWorkflowSources(noBuildOnlyNotice).join('\n'), /build-only run must state/);

  const noMainMode = { ...sources, release: sources.release.replace('scripts/release-version.mjs --main-build', 'scripts/release-version.mjs') };
  assert.match(validateWorkflowSources(noMainMode).join('\n'), /main-build version mode/);

  const noBundletool = { ...sources, release: sources.release.replace('--bundletool', '--skip-bundle') };
  assert.match(validateWorkflowSources(noBundletool).join('\n'), /AAB manifest with bundletool/);

  const noLock = { ...sources, release: sources.release.replaceAll('refs/openhybrid/release-lock', 'refs/ignored') };
  assert.match(validateWorkflowSources(noLock).join('\n'), /repository-wide release lock/);

  const noTrap = { ...sources, release: sources.release.replace('trap cleanup EXIT', 'true') };
  assert.match(validateWorkflowSources(noTrap).join('\n'), /cleaned up on exit/);

  const noRepo = { ...sources, release: sources.release.replace('            --repo "$GITHUB_REPOSITORY" \\\n', '') };
  assert.match(validateWorkflowSources(noRepo).join('\n'), /pass the repository explicitly/);

  const badCleanup = { ...sources, release: sources.release.replace('git -C "$GITHUB_WORKSPACE" push origin --delete', 'git push origin --delete') };
  assert.match(validateWorkflowSources(badCleanup).join('\n'), /deleted from the repository even after staging assets/);

  const noPrivateNotice = { ...sources, release: sources.release.replace('not private distribution', 'distribution') };
  assert.match(validateWorkflowSources(noPrivateNotice).join('\n'), /non-private distribution/);
});


test('failure injection: short-lived artifact retention policy cannot regress', () => {
  const longBrowser = { ...sources, verify: sources.verify.replace(
    'retention-days: 1',
    'retention-days: 90',
  ) };
  assert.match(validateWorkflowSources(longBrowser).join('\n'), /successful runs for 1 day/);

  const unconditionalBrowserFailure = { ...sources, verify: sources.verify.replace(
    '      - name: Upload failed shard report\n        if: failure()',
    '      - name: Upload failed shard report\n        if: always()',
  ) };
  assert.match(validateWorkflowSources(unconditionalBrowserFailure).join('\n'), /failed report for diagnostics/);

  const noAndroidDiagnostics = { ...sources, verify: sources.verify.replace(
    "      - name: Upload failed Android diagnostics\n        if: failure() && steps.stage_android_diagnostics.outcome == 'success' && steps.privacy_audit_android_diagnostics.outcome == 'success'",
    '      - name: Upload failed Android diagnostics\n        if: always()',
  ) };
  assert.match(validateWorkflowSources(noAndroidDiagnostics).join('\n'), /temporary failure diagnostics only/);

  const longAndroid = { ...sources, verify: sources.verify.replace(
    '          # for 3 days only; successful verification uploads no APK. The\n          # staged bundle is path-sanitized and privacy-audited before upload.\n          retention-days: 3\n          if-no-files-found: error',
    '          retention-days: 30\n          if-no-files-found: error',
  ) };
  assert.match(validateWorkflowSources(longAndroid).join('\n'), /Android verification diagnostics must be retained for 3 days/);

  const longSemgrep = { ...sources, codeql: sources.codeql.replace(
    'retention-days: 1',
    'retention-days: 90',
  ) };
  assert.match(validateWorkflowSources(longSemgrep).join('\n'), /Semgrep reports/);

  const unconditionalCandidate = { ...sources, release: sources.release.replace(
    "      - name: Upload candidate release assets\n        # Build-only manual runs are a temporary QA channel (7 days). A\n        # publishing tag run uses the durable GitHub Release assets instead;\n        # the failure-only recovery upload below covers a failed publication.\n        if: needs.guard.outputs.publish != 'true'\n",
    '      - name: Upload candidate release assets\n',
  ) };
  assert.match(validateWorkflowSources(unconditionalCandidate).join('\n'), /build-only runs/);

  const longCandidate = { ...sources, release: sources.release.replace(
    '          retention-days: 7\n          if-no-files-found: error',
    '          retention-days: 30\n          if-no-files-found: error',
  ) };
  assert.match(validateWorkflowSources(longCandidate).join('\n'), /retained for 7 days/);

  const noRecovery = { ...sources, release: sources.release.replace(
    '      - name: Upload failed release recovery assets\n',
    '      - name: Removed recovery assets\n',
  ) };
  assert.match(validateWorkflowSources(noRecovery).join('\n'), /failed publication recovery assets must be retained for 7 days/);
});

test('failure injection: Android failure diagnostics require sanitized staging and privacy audit before upload', () => {
  const noStageId = { ...sources, verify: sources.verify.replace('        id: stage_android_diagnostics\n', '') };
  assert.match(validateWorkflowSources(noStageId).join('\n'), /diagnostic staging outcome/);

  const rawLogStage = { ...sources, verify: sources.verify.replace(
    'sanitize /tmp/openhybrid-verify-build.log "$DIAG_DIR/gradle.log"',
    'cp /tmp/openhybrid-verify-build.log "$DIAG_DIR/gradle.log"',
  ) };
  assert.match(validateWorkflowSources(rawLogStage).join('\n'), /failure logs must be sanitized/);

  const skippedPrivacyAudit = { ...sources, verify: sources.verify.replace(
    '      - name: Privacy audit failed Android diagnostics\n        id: privacy_audit_android_diagnostics\n        if: failure() && steps.stage_android_diagnostics.outcome == \'success\'',
    '      - name: Privacy audit failed Android diagnostics\n        id: privacy_audit_android_diagnostics\n        if: always()',
  ) };
  assert.match(validateWorkflowSources(skippedPrivacyAudit).join('\n'), /privacy audit must require successful staging/);

  const missingPrivacyAudit = { ...sources, verify: sources.verify.replace(
    "        if: failure() && steps.stage_android_diagnostics.outcome == 'success' && steps.privacy_audit_android_diagnostics.outcome == 'success'",
    "        if: failure() && steps.stage_android_diagnostics.outcome == 'success'",
  ) };
  assert.match(validateWorkflowSources(missingPrivacyAudit).join('\n'), /only after staging and privacy audit succeed/);

  const unauditedPrivacyPath = { ...sources, verify: sources.verify.replace(
    'node scripts/privacy-check.mjs --artifact "$DIAG_DIR"',
    'node scripts/privacy-check.mjs --artifact "/tmp"',
  ) };
  assert.match(validateWorkflowSources(unauditedPrivacyPath).join('\n'), /publication privacy audit before upload/);

  const rawUploadPath = { ...sources, verify: sources.verify.replace(
    '          path: ${{ runner.temp }}/android-diagnostics\n',
    '          path: /tmp/openhybrid-verify-build.log\n',
  ) };
  assert.match(validateWorkflowSources(rawUploadPath).join('\n'), /staged diagnostic bundle/);
});

test('failure injection: failed-release recovery is fail-closed on every prerequisite outcome', () => {
  const removeCondition = (fragment) => {
    assert.ok(sources.release.includes(fragment), `fixture fragment missing: ${fragment}`);
    return { ...sources, release: sources.release.replace(fragment, '') };
  };

  // GitHub applies implicit success() when an if: condition has no status-check
  // function; recovery must explicitly override it without allowing cancellation.
  const missingStatusOverride = removeCondition('            failure()\n            && !cancelled()\n');
  assert.match(validateWorkflowSources(missingStatusOverride).join('\n'), /failure\(\) && !cancelled\(\) status-check override/);
  const missingFailureOverride = removeCondition('            failure()\n');
  assert.match(validateWorkflowSources(missingFailureOverride).join('\n'), /failure\(\) && !cancelled\(\) status-check override/);
  const missingCancelledGuard = removeCondition('            && !cancelled()\n');
  assert.match(validateWorkflowSources(missingCancelledGuard).join('\n'), /failure\(\) && !cancelled\(\) status-check override/);
  const lateStatusOverride = { ...sources, release: sources.release.replace(
    "            failure()\n            && !cancelled()\n            && needs.guard.result == 'success'\n",
    "            needs.guard.result == 'success'\n            && failure()\n            && !cancelled()\n",
  ) };
  assert.match(validateWorkflowSources(lateStatusOverride).join('\n'), /failure\(\) && !cancelled\(\) status-check override/);

  // Privacy audit failure, skipped or unconfirmed prevents recovery upload.
  assert.match(validateWorkflowSources(removeCondition("            && steps.privacy_audit_release.outcome == 'success'\n")).join('\n'),
    /recovery upload requires successful artifact privacy audit/);
  const invertedPrivacy = { ...sources, release: sources.release.replace(
    "steps.privacy_audit_release.outcome == 'success'",
    "steps.privacy_audit_release.outcome == 'failure'",
  ) };
  assert.match(validateWorkflowSources(invertedPrivacy).join('\n'), /recovery upload requires successful artifact privacy audit/);

  // Signing and integrity failure or skipped verification prevents recovery upload.
  assert.match(validateWorkflowSources(removeCondition("            && steps.verify_signed.outcome == 'success'\n")).join('\n'),
    /recovery upload requires successful signing and integrity verification/);
  const missingVerifyStepId = { ...sources, release: sources.release.replace('        id: verify_signed\n', '') };
  assert.match(validateWorkflowSources(missingVerifyStepId).join('\n'), /signing and integrity verification must expose its outcome/);
  const noGarminIntegrityCheck = { ...sources, release: sources.release.replace('            --require-garmin-personal', '') };
  assert.match(validateWorkflowSources(noGarminIntegrityCheck).join('\n'), /Garmin bridge is compiled/);

  // Asset preparation failure or skipped preparation prevents recovery upload.
  assert.match(validateWorkflowSources(removeCondition("            && steps.prepare_release.outcome == 'success'\n")).join('\n'),
    /recovery upload requires successful asset preparation/);

  // Build/signing preparation and trusted tooling prerequisites are explicit.
  assert.match(validateWorkflowSources(removeCondition("            && steps.decode_keystore.outcome == 'success'\n")).join('\n'),
    /recovery upload requires successful signing keystore decoding/);
  assert.match(validateWorkflowSources(removeCondition("            && steps.build_signed.outcome == 'success'\n")).join('\n'),
    /recovery upload requires successful signed build/);
  assert.match(validateWorkflowSources(removeCondition("            && steps.install_bundletool.outcome == 'success'\n")).join('\n'),
    /recovery upload requires successful trusted bundletool installation/);

  // Only actual publication failure after authorised tag publication permits recovery.
  assert.match(validateWorkflowSources(removeCondition("            && steps.publish_release.outcome == 'failure'\n")).join('\n'),
    /recovery upload requires actual publication failure/);
  const publishedSuccess = { ...sources, release: sources.release.replace(
    "steps.publish_release.outcome == 'failure'",
    "steps.publish_release.outcome == 'success'",
  ) };
  assert.match(validateWorkflowSources(publishedSuccess).join('\n'), /recovery upload requires actual publication failure/);
  assert.match(validateWorkflowSources(removeCondition("            && needs.guard.outputs.publish == 'true'\n")).join('\n'),
    /recovery upload requires an authorised publishing run/);
  assert.match(validateWorkflowSources(removeCondition("            && needs.guard.outputs.mode == 'tag'\n")).join('\n'),
    /recovery upload requires authorised tag mode/);
  const looseOrCondition = { ...sources, release: sources.release.replace(
    "            && steps.publish_release.outcome == 'failure'\n",
    "            && (steps.publish_release.outcome == 'failure' || failure())\n",
  ) };
  assert.match(validateWorkflowSources(looseOrCondition).join('\n'), /fail-closed conjunction of explicit outcomes/);

  // Recovery includes only explicitly approved public release files.
  const broadRecoveryPath = { ...sources, release: sources.release.replace(
    '          path: |\n            ${{ runner.temp }}/release-assets/OpenHybrid-${{ needs.guard.outputs.version_name }}.apk\n            ${{ runner.temp }}/release-assets/SHA256SUMS.txt\n',
    '          path: ${{ runner.temp }}/release-assets\n',
  ) };
  assert.match(validateWorkflowSources(broadRecoveryPath).join('\n'), /explicitly approved public APK and checksums/);
  const aabRecoveryPath = { ...sources, release: sources.release.replace(
    '            ${{ runner.temp }}/release-assets/SHA256SUMS.txt\n',
    '            ${{ runner.temp }}/release-assets/SHA256SUMS.txt\n            ${{ runner.temp }}/release-assets/OpenHybrid-${{ needs.guard.outputs.version_name }}.aab\n',
  ) };
  assert.match(validateWorkflowSources(aabRecoveryPath).join('\n'), /explicitly approved public APK and checksums/);

  // Build-only candidate behaviour remains distinct from publishing recovery.
  const candidateOnPublish = { ...sources, release: sources.release.replace(
    "if: needs.guard.outputs.publish != 'true'",
    "if: needs.guard.outputs.publish == 'true'",
  ) };
  assert.match(validateWorkflowSources(candidateOnPublish).join('\n'), /build-only runs/);
  assert.match(sources.release, /name:\s*openhybrid-\$\{\{\s*needs\.guard\.outputs\.version_name\s*\}\}-\$\{\{\s*github\.run_id\s*\}\}/);
});

test('public release assets are APK + checksums only; the AAB is verified but kept private', () => {
  const withAabAsset = { ...sources, release: sources.release.replace(
    'sha256sum "$apk_name" > "SHA256SUMS.txt"',
    'aab_name="OpenHybrid-$VERSION_NAME.aab"\n          cp android/app/build/outputs/bundle/release/app-release.aab "$dest/$aab_name"\n          sha256sum "$apk_name" "$aab_name" > "SHA256SUMS.txt"',
  ) };
  assert.match(validateWorkflowSources(withAabAsset).join('\n'), /AAB must stay private/);

  const withAabRelease = { ...sources, release: sources.release.replace(
    '            "OpenHybrid-$VERSION_NAME.apk" \\\n            "SHA256SUMS.txt"',
    '            "OpenHybrid-$VERSION_NAME.apk" \\\n            "OpenHybrid-$VERSION_NAME.aab" \\\n            "SHA256SUMS.txt"',
  ) };
  assert.match(validateWorkflowSources(withAabRelease).join('\n'), /never the AAB/);

  const noAabVerify = { ...sources, release: sources.release.replace(
    '            --aab android/app/build/outputs/bundle/release/app-release.aab \\\n',
    '',
  ) };
  assert.match(validateWorkflowSources(noAabVerify).join('\n'), /verify the signed AAB internally/);
});
