import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import os from 'node:os';
import {
  BROWSER_CHECK_INVENTORY, browserInventoryFingerprint, checkTimeoutSeconds, checksForShard,
} from './lib/browser-check-inventory.mjs';
import { buildBrowserCheckReport } from './lib/browser-check-report.mjs';
import { CHECK_TOKEN_ENV, killProcessTree } from './lib/process-tree.mjs';
import {
  resolveConcurrency, resolveTimeoutSeconds, resolveRetries, resolveShard, resolveReportPath,
} from './lib/browser-runner-options.mjs';

// The inventory is the ONE list. A per-check ceiling keeps a slow machine from
// failing a correct run without making every failure wait longer.
const CHECK_TIMEOUT_SECONDS = Object.fromEntries(
  BROWSER_CHECK_INVENTORY
    .map(({ script }) => [script, checkTimeoutSeconds(script)])
    .filter(([, seconds]) => seconds),
);

// Run EVERY check, then fail at the end.
//
// This used to exit on the first non-zero status. One environment-sensitive
// check — running-analytics-check, whose performance threshold takes ~15s on a
// slow machine against ~2s in CI — therefore hid the ~14 checks queued behind
// it, so a developer could not see the rest of the suite locally at all and had
// to rediscover each check by hand. A failure still fails the run; it just no
// longer suppresses the remaining evidence.
//
// `--bail` restores the old stop-on-first-failure behaviour for a fast local
// loop when you already know what you are looking for.
//
// Checks are independent (each binds port 0 and launches its own Playwright
// context), so they run through a small worker pool instead of one blocking
// spawnSync at a time. Output is buffered per check and printed as one block
// when it finishes: the suite is 65 checks and well over 7 minutes serially, mostly
// browser startup, so overlapping them is the difference between a coffee and
// a glance. `--serial` restores the sequential loop when debugging.
//
// `--shard=INDEX/TOTAL` runs one duration-balanced slice of the inventory. CI
// uses 1/3, 2/3 and 3/3 on three independent runners; the aggregate job reads
// each `--report=PATH` file and proves the inventory ran exactly once.
const args = process.argv.slice(2);
const bail = args.includes('--bail');

let concurrency;
let timeoutSeconds;
let retries;
let shard;
let reportPath;
try {
  concurrency = resolveConcurrency(args, os.availableParallelism?.() ?? os.cpus().length);
  timeoutSeconds = resolveTimeoutSeconds(args);
  retries = resolveRetries(args);
  shard = resolveShard(args);
  reportPath = resolveReportPath(args);
} catch (err) {
  console.error(`browser:verify — ${err instanceof Error ? err.message : String(err)}`);
  process.exit(2);
}

const checks = shard
  ? checksForShard(shard.index, shard.total).map((entry) => entry.script)
  : BROWSER_CHECK_INVENTORY.map((entry) => entry.script);
if (shard) {
  const planned = checksForShard(shard.index, shard.total);
  const seconds = planned.reduce((sum, entry) => sum + entry.seconds, 0);
  console.log(`browser:verify — shard ${shard.index}/${shard.total}: ${checks.length} of ${BROWSER_CHECK_INVENTORY.length} checks, ${seconds.toFixed(1)}s measured baseline`);
}

const failed = [];
/** @type {Array<{script:string,ok:boolean,attempts:number,timedOut:boolean,seconds:number}>} */
const results = [];
let ran = 0;
let retried = 0;
let nextIndex = 0;
let bailing = false;
const startedAt = Date.now();
/** @type {Map<import('node:child_process').ChildProcess, string>} */
const activeChildren = new Map();

// Ctrl-C must not leave 3 Chromium trees running in the background.
for (const signal of /** @type {const} */ (['SIGINT', 'SIGTERM'])) {
  process.on(signal, () => {
    for (const [child, token] of activeChildren) killProcessTree(child, { token });
    process.exit(signal === 'SIGINT' ? 130 : 143);
  });
}

/**
 * Run one attempt of a check. Resolves with its buffered output rather than
 * printing, so a timed-out attempt can be retried before the final block.
 *
 * @param {string} check
 * @returns {Promise<{status:number, output:string, seconds:string, timedOut:boolean}>}
 */
function runAttempt(check, timeout) {
  const started = Date.now();

  return new Promise((resolve) => {
    // Chromium escapes the check's process group into its own session, so the
    // group signal alone cannot reach it. Every process spawned for this
    // attempt inherits this token; the cleanup sweep finds the browser by it
    // even after the check has exited and the browser has been reparented.
    const token = `openhybrid-check-${randomUUID()}`;
    const child = spawn(process.execPath, [check, '--required'], {
      cwd: process.cwd(),
      env: { ...process.env, OPENHYBRID_BROWSER_REQUIRED: '1', [CHECK_TOKEN_ENV]: token },
      stdio: ['ignore', 'pipe', 'pipe'],
      // A dedicated process group still lets one kill take normal descendants.
      detached: process.platform !== 'win32',
    });
    activeChildren.set(child, token);

    let output = '';
    let timedOut = false;
    let settled = false;
    /** @type {NodeJS.Timeout|undefined} */
    let timer;

    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      activeChildren.delete(child);
      resolve({
        status: timedOut ? 124 : (typeof code === 'number' ? code : 1),
        output,
        seconds: ((Date.now() - started) / 1000).toFixed(1),
        timedOut,
      });
    };

    timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child, { token });
    }, timeout * 1000);

    child.stdout.on('data', (chunk) => { output += chunk.toString(); });
    child.stderr.on('data', (chunk) => { output += chunk.toString(); });
    child.on('error', (err) => {
      output += `${err.stack || err.message}\n`;
      if (!child.pid) finish(1);
    });
    child.on('close', (code) => {
      // On every close, sweep this attempt's token. Playwright closes its own
      // browser on the normal path, so this is a no-op there; after a crash or
      // timeout it removes the browser before the retry starts. Without this,
      // orphans accumulate across runs and starve later checks of CPU.
      killProcessTree(child, { token });
      finish(code);
    });
  });
}

/** @param {number} index */
async function runCheck(index) {
  const check = checks[index];
  const started = Date.now();
  console.log(`▶ ${check}`);

  const attemptTimeout = CHECK_TIMEOUT_SECONDS[check] || timeoutSeconds;
  let result;
  let attemptsUsed = 0;
  for (let attempt = 0; attempt <= retries; attempt++) {
    result = await runAttempt(check, attemptTimeout);
    attemptsUsed = attempt;
    if (!result.timedOut || attempt === retries) break;
    retried++;
    console.log(`↻ ${check} timed out after ${attemptTimeout}s — retrying (${attempt + 1}/${retries})`);
    // Keep a hung attempt's evidence, but do not let it masquerade as the
    // successful attempt's output in the final block.
    if (result.output) {
      process.stdout.write(result.output.endsWith('\n') ? result.output : `${result.output}\n`);
    }
  }

  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const verdict = result.status === 0
    ? (attemptsUsed > 0 ? 'PASS (retry)' : 'PASS')
    : (result.timedOut ? 'FAIL (timeout)' : 'FAIL');
  if (result.timedOut) {
    result.output += `\n[runner] ${check} exceeded ${attemptTimeout}s and was killed.\n`;
  }
  // One write per check keeps concurrent blocks from interleaving mid-line.
  process.stdout.write(`\n=== ${check} — ${verdict} (${seconds}s) ===\n${result.output}${result.output.endsWith('\n') || !result.output ? '' : '\n'}`);
  results.push({
    script: check,
    ok: result.status === 0,
    attempts: attemptsUsed + 1,
    timedOut: result.timedOut,
    seconds: Number(seconds),
  });
  if (result.status !== 0) {
    failed.push({ check, status: result.status, index });
    if (bail) bailing = true;
  }
  ran++;
}

async function worker() {
  while (!bailing) {
    const index = nextIndex++;
    if (index >= checks.length) return;
    await runCheck(index);
  }
}

await Promise.all(Array.from({ length: Math.min(concurrency, checks.length) }, () => worker()));

const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
const retryNote = retried ? `, ${retried} timeout retr${retried === 1 ? 'y' : 'ies'}` : '';
if (reportPath) {
  const report = buildBrowserCheckReport({
    shard: shard || null,
    results,
    inventoryHash: browserInventoryFingerprint(),
    provenance: {
      runId: process.env.GITHUB_RUN_ID || null,
      runAttempt: Number.parseInt(process.env.GITHUB_RUN_ATTEMPT || '', 10) || null,
      headSha: process.env.GITHUB_SHA || null,
      prHeadSha: process.env.OPENHYBRID_PR_HEAD_SHA || null,
      workflow: process.env.GITHUB_WORKFLOW || null,
    },
    startedAt: new Date(startedAt).toISOString(),
    elapsedSeconds: Number(elapsed),
    concurrency,
    retries,
  });
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`\nShard report: ${reportPath}`);
}
if (failed.length) {
  // Counts describe what actually RAN. Reporting "N passed" for checks that were
  // never executed (the --bail case) would be the same kind of false reassurance
  // the stop-on-first-failure behaviour was hiding.
  failed.sort((a, b) => a.index - b.index);
  const skipped = checks.length - ran;
  console.error(`\n${failed.length} of ${ran} browser checks run FAILED (${elapsed}s at concurrency ${concurrency}${retryNote}):`);
  for (const { check, status } of failed) console.error(`  ✗ ${check} (exit ${status})`);
  console.error(`${ran - failed.length} passed${skipped ? `, ${skipped} not run (--bail)` : ''}.`);
  process.exitCode = failed[0].status;
} else {
  console.log(`\nAll ${checks.length} required browser checks passed in ${elapsed}s (concurrency ${concurrency}${retryNote}).`);
}
