// @ts-check
// =============================================================================
// ANDROID RELEASE ARTIFACT VERIFICATION
//
// Enforces the existing identity and embedded metadata on the signed artifacts
// before a milestone can be published: application ID, versionName,
// versionCode, the APK signing certificate and the AAB signing certificate.
// The expected values come from the milestone guard; the certificate and app ID
// are the fixed project identity, not release inputs.
//
//   node scripts/verify-android-release.mjs --apk <apk> --aab <aab> \
//     --version-code <n> --version-name <semver> [--require-garmin-personal]
// =============================================================================
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import {
  RELEASE_APPLICATION_ID, RELEASE_CERTIFICATE_SHA256,
} from './lib/release-version.mjs';

/** @param {unknown} value */
export function normaliseFingerprint(value) {
  return String(value ?? '').replace(/[^0-9a-f]/gi, '').toLowerCase();
}

/** @param {unknown} output */
export function parseBadgingPackage(output) {
  const text = String(output ?? '');
  const match = /^package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'/m.exec(text);
  if (!match) return null;
  return { appId: match[1], versionCode: Number(match[2]), versionName: match[3] };
}

/** @param {unknown} output */
export function parseApkSignerCertificates(output) {
  const text = String(output ?? '');
  const values = [];
  // build-tools <=36 printed `Signer #1 certificate SHA-256 digest: ...`.
  // build-tools 37 prints `V2 Signer: certificate SHA-256 digest: ...` and
  // `V3.0 Signer: certificate SHA-256 digest: ...`. Accept both so a toolchain
  // upgrade cannot silently turn a valid signature into an empty certificate.
  const pattern = /(?:Signer #\d+ certificate|V[\d.]+ Signer(?: #\d+)?: certificate) SHA-256 digest:\s*([0-9a-f:]+)/gi;
  for (const match of text.matchAll(pattern)) {
    values.push(normaliseFingerprint(match[1]));
  }
  return values;
}

/** Safe shape summary for a failed parse; never includes certificate material. */
export function describeApkSignerOutput(output) {
  const text = String(output ?? '');
  const labels = [...text.matchAll(/^(?:Signer #\d+|V[\d.]+ Signer(?: #\d+)?):?/gmi)]
    .map((match) => match[0].replace(/:$/, ''))
    .slice(0, 4);
  return `lines=${text ? text.split(/\r?\n/).filter(Boolean).length : 0}, signerLabels=${labels.join('|') || 'none'}`;
}

/** @param {unknown} output */
export function parseBundleManifest(output) {
  const text = String(output ?? '');
  const manifest = /<manifest\b[^>]*>/.exec(text)?.[0];
  if (!manifest) return null;
  const attribute = (name) => {
    const match = new RegExp(`${name.replace(':', '\\:')}="([^"]+)"`).exec(manifest);
    return match ? match[1] : null;
  };
  const appId = attribute('package');
  const versionCode = Number(attribute('android:versionCode'));
  const versionName = attribute('android:versionName');
  if (!appId || !Number.isInteger(versionCode) || !versionName) return null;
  return { appId, versionCode, versionName };
}

/** Markers emitted only when the Garmin Personal API bridge is compiled in.
 * The release build flag is a Gradle compile-time constant: when disabled, R8
 * removes the interface registration (HybridGarminBridge) and the Garmin API
 * client endpoint. Requiring both fails closed against a silent fallback. */
export const GARMIN_PERSONAL_BRIDGE_MARKERS = Object.freeze([
  'HybridGarminBridge',
  'https://personal.connectapi.garmin.com',
]);

/** Parse the string table of one DEX buffer. Returns [] for a malformed file. */
export function parseDexStrings(buffer) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (bytes.length < 0x70 || bytes.toString('latin1', 0, 4) !== 'dex\n') return [];
  const stringIdsSize = bytes.readUInt32LE(0x38);
  const stringIdsOff = bytes.readUInt32LE(0x3c);
  if (stringIdsSize > 2_000_000 || stringIdsOff + stringIdsSize * 4 > bytes.length) return [];
  const strings = [];
  for (let index = 0; index < stringIdsSize; index += 1) {
    const dataOff = bytes.readUInt32LE(stringIdsOff + index * 4);
    if (dataOff >= bytes.length) continue;
    let offset = dataOff;
    let shift = 0;
    let total = 0;
    let complete = false;
    for (let count = 0; count < 5 && offset < bytes.length; count += 1) {
      const byte = bytes[offset];
      offset += 1;
      total |= (byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) { complete = true; break; }
      shift += 7;
    }
    if (!complete || total < 0 || offset >= bytes.length) continue;
    let end = offset;
    while (end < bytes.length && bytes[end] !== 0) end += 1;
    strings.push(bytes.toString('utf8', offset, end));
  }
  return strings;
}

/** Extract all DEX string tables from an APK using the host unzip tool. */
export function inspectApkDexStrings(apk) {
  const names = execFileSync('unzip', ['-Z1', apk], { encoding: 'utf8' })
    .split(/\r?\n/)
    .filter((name) => /^classes\d*\.dex$/.test(name));
  if (!names.length) return [];
  const strings = [];
  for (const name of names) {
    const bytes = execFileSync('unzip', ['-p', apk, name], { maxBuffer: 128 * 1024 * 1024 });
    strings.push(...parseDexStrings(bytes));
  }
  return strings;
}

/** Fail closed when a release claims Garmin Personal API support but the
 * compiled APK has fallen back to a Garmin-disabled build. */
export function verifyGarminPersonalCompiled(dexStrings) {
  const strings = new Set(Array.isArray(dexStrings) ? dexStrings : []);
  const errors = [];
  for (const marker of GARMIN_PERSONAL_BRIDGE_MARKERS) {
    if (!strings.has(marker)) {
      errors.push(`the APK does not include the compiled Garmin Personal API bridge (missing ${marker})`);
    }
  }
  return errors;
}

/** Release packaging facts that aapt2 badging reports separately from identity. */
export function parseBadgingReleaseFacts(output) {
  const text = String(output ?? '');
  const target = /targetSdkVersion:'(\d+)'/.exec(text);
  return {
    debuggable: /^application-debuggable$/m.test(text),
    targetSdk: target ? Number(target[1]) : null,
  };
}

/** @param {unknown} output */
export function parseKeytoolFingerprints(output) {
  const text = String(output ?? '');
  const values = [];
  for (const match of text.matchAll(/SHA256:\s*([0-9A-F:]+)/gi)) {
    values.push(normaliseFingerprint(match[1]));
  }
  return values;
}

/**
 * @param {{appId:string|null, versionCode:number|null, versionName:string|null,
 *   aabAppId:string|null, aabVersionCode:number|null, aabVersionName:string|null,
 *   aabSignatureValid:boolean, apkCertificates:string[], aabCertificates:string[],
 *   expected:{appId:string, versionCode:number, versionName:string, certSha256:string}}} input
 * @returns {string[]}
 */
export function verifyArtifactMetadata(input) {
  const errors = [];
  const expectedCert = normaliseFingerprint(input.expected.certSha256);
  if (input.appId !== input.expected.appId) {
    errors.push(`application ID ${String(input.appId)} does not match ${input.expected.appId}`);
  }
  if (input.versionCode !== input.expected.versionCode) {
    errors.push(`APK versionCode ${String(input.versionCode)} does not match ${input.expected.versionCode}`);
  }
  if (input.versionName !== input.expected.versionName) {
    errors.push(`APK versionName ${String(input.versionName)} does not match ${input.expected.versionName}`);
  }
  if (input.aabAppId !== input.expected.appId) {
    errors.push(`AAB application ID ${String(input.aabAppId)} does not match ${input.expected.appId}`);
  }
  if (input.aabVersionCode !== input.expected.versionCode) {
    errors.push(`AAB versionCode ${String(input.aabVersionCode)} does not match ${input.expected.versionCode}`);
  }
  if (input.aabVersionName !== input.expected.versionName) {
    errors.push(`AAB versionName ${String(input.aabVersionName)} does not match ${input.expected.versionName}`);
  }
  if (!input.aabSignatureValid) errors.push('the AAB signature is not valid');
  if (input.apkCertificates.length === 0) {
    errors.push('the APK signing certificate could not be read');
  } else if (input.apkCertificates.some((value) => value !== expectedCert)) {
    errors.push('the APK signing certificate does not match the existing release certificate');
  }
  if (input.aabCertificates.length === 0) {
    errors.push('the AAB signing certificate could not be read');
  } else if (input.aabCertificates.some((value) => value !== expectedCert)) {
    errors.push('the AAB signing certificate does not match the existing release certificate');
  }
  return errors;
}

/** @param {string} name */
function sdkBuildTool(name) {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (!sdk) throw new Error('ANDROID_HOME/ANDROID_SDK_ROOT is not set');
  const buildTools = path.join(sdk, 'build-tools');
  if (!existsSync(buildTools)) throw new Error(`no Android build-tools under ${buildTools}`);
  const versions = readdirSync(buildTools).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  for (let index = versions.length - 1; index >= 0; index--) {
    const candidate = path.join(buildTools, versions[index], name);
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`${name} was not found in any Android build-tools version`);
}

function main() {
  const args = process.argv.slice(2);
  const option = (name) => {
    const index = args.indexOf(name);
    return index >= 0 ? args[index + 1] : null;
  };
  const apk = option('--apk');
  const aab = option('--aab');
  const versionCode = Number(option('--version-code'));
  const versionName = option('--version-name');
  const bundletool = option('--bundletool');
  const requireGarminPersonal = args.includes('--require-garmin-personal');
  const appId = option('--app-id') || RELEASE_APPLICATION_ID;
  const certSha256 = option('--cert-sha256') || RELEASE_CERTIFICATE_SHA256;
  if (!apk || !aab || !Number.isInteger(versionCode) || !versionName || !bundletool) {
    console.error('usage: node scripts/verify-android-release.mjs --apk <apk> --aab <aab> --bundletool <jar> --version-code <n> --version-name <x.y.z> [--require-garmin-personal]');
    process.exit(2);
  }
  if (!existsSync(bundletool)) {
    console.error(`bundletool jar missing: ${bundletool}`);
    process.exit(1);
  }
  for (const file of [apk, aab]) {
    if (!existsSync(file) || statSync(file).size === 0) {
      console.error(`release artifact missing or empty: ${file}`);
      process.exit(1);
    }
  }

  try {
    const aapt2 = sdkBuildTool('aapt2');
    const apksigner = sdkBuildTool('apksigner');
    const badging = execFileSync(aapt2, ['dump', 'badging', apk], { encoding: 'utf8' });
    const packageInfo = parseBadgingPackage(badging);
    const releaseFacts = parseBadgingReleaseFacts(badging);
    const bundleManifest = parseBundleManifest(execFileSync(
      'java', ['-jar', bundletool, 'dump', 'manifest', `--bundle=${aab}`], { encoding: 'utf8' },
    ));
    const aabSignature = execFileSync('jarsigner', ['-verify', aab], { encoding: 'utf8' });
    const apkSignerOutput = execFileSync(
      apksigner, ['verify', '--print-certs', apk], { encoding: 'utf8' },
    );
    const apkCertificates = parseApkSignerCertificates(apkSignerOutput);
    if (!apkCertificates.length) {
      console.error(`apksigner diagnostic: exit 0; ${describeApkSignerOutput(apkSignerOutput)}`);
    }
    const aabCertificates = parseKeytoolFingerprints(execFileSync(
      'keytool', ['-printcert', '-jarfile', aab], { encoding: 'utf8' },
    ));
    const errors = verifyArtifactMetadata({
      appId: packageInfo?.appId ?? null,
      versionCode: packageInfo?.versionCode ?? null,
      versionName: packageInfo?.versionName ?? null,
      aabAppId: bundleManifest?.appId ?? null,
      aabVersionCode: bundleManifest?.versionCode ?? null,
      aabVersionName: bundleManifest?.versionName ?? null,
      aabSignatureValid: /jar verified\./i.test(aabSignature),
      apkCertificates,
      aabCertificates,
      expected: { appId, versionCode, versionName, certSha256 },
    });
    if (releaseFacts.debuggable) errors.push('the APK is debuggable; public releases must be non-debuggable release builds');
    if (releaseFacts.targetSdk !== 36) {
      errors.push(`APK targetSdk ${String(releaseFacts.targetSdk)} does not match the required targetSdk 36`);
    }
    if (requireGarminPersonal) {
      errors.push(...verifyGarminPersonalCompiled(inspectApkDexStrings(apk)));
    }
    if (errors.length) {
      console.error(`release artifact verification FAILED (${errors.length}):`);
      for (const error of errors) console.error(`  - ${error}`);
      process.exit(1);
    }
    console.log(`release artifact verification OK — ${appId} ${versionName} (${versionCode}), certificate ${normaliseFingerprint(certSha256)}`);
  } catch (error) {
    console.error(`release artifact verification failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
