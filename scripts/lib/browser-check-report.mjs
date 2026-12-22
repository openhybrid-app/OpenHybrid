// @ts-check
// =============================================================================
// BROWSER SHARD REPORT (scripts/lib/browser-check-report.mjs)
//
// The runner writes one small JSON report per shard. The aggregate CI job reads
// every artifact from the run and proves the claim the shard planner makes:
// every required check ran exactly once, in the shard the inventory assigned,
// and passed. The report is diagnostics, not a second source of truth — its
// check list is compared against `browser-check-inventory.mjs`.
//
// Reports carry provenance (run id, run attempt, head SHA and inventory
// fingerprint). When a failed shard is rerun, GitHub keeps the older
// artifact as well as the new one; the aggregate selects the latest attempt for
// each shard and refuses a report from another commit, run or inventory. An old
// passing artifact therefore cannot hide a newer failure.
// =============================================================================
import {
  BROWSER_CHECK_INVENTORY, BROWSER_CHECK_SHARD_COUNT, browserInventoryFingerprint, checksForShard,
} from './browser-check-inventory.mjs';

export const BROWSER_REPORT_KIND = 'openhybrid-browser-shard-report';
export const BROWSER_REPORT_VERSION = 2;

/**
 * @typedef {Object} BrowserCheckResult
 * @property {string} script
 * @property {boolean} ok
 * @property {number} attempts
 * @property {boolean} timedOut
 * @property {number} seconds
 *
 * @typedef {Object} BrowserShardReport
 * @property {string} kind
 * @property {number} version
 * @property {{index:number,total:number}|null} shard
 * @property {number} inventoryTotal
 * @property {string} inventoryHash
 * @property {string|null} runId
 * @property {number|null} runAttempt
 * @property {string|null} headSha
 * @property {string|null} prHeadSha
 * @property {string|null} workflow
 * @property {string} startedAt
 * @property {number} elapsedSeconds
 * @property {number} concurrency
 * @property {number} retries
 * @property {Array<{script:string,status:'passed'|'failed'|'timeout',attempts:number,seconds:number}>} checks
 */

/**
 * @param {{shard:{index:number,total:number}|null, results:BrowserCheckResult[],
 *   inventoryTotal?:number, inventoryHash?:string, startedAt:string, elapsedSeconds:number,
 *   concurrency:number, retries:number,
 *   provenance?:{runId?:string|null,runAttempt?:number|null,headSha?:string|null,prHeadSha?:string|null,workflow?:string|null}}} input
 * @returns {BrowserShardReport}
 */
export function buildBrowserCheckReport(input) {
  const provenance = input.provenance || {};
  return {
    kind: BROWSER_REPORT_KIND,
    version: BROWSER_REPORT_VERSION,
    shard: input.shard,
    inventoryTotal: input.inventoryTotal ?? BROWSER_CHECK_INVENTORY.length,
    inventoryHash: input.inventoryHash ?? browserInventoryFingerprint(),
    runId: provenance.runId == null ? null : String(provenance.runId),
    runAttempt: Number.isInteger(provenance.runAttempt) && Number(provenance.runAttempt) > 0
      ? Number(provenance.runAttempt) : null,
    headSha: provenance.headSha == null ? null : String(provenance.headSha),
    prHeadSha: provenance.prHeadSha == null ? null : String(provenance.prHeadSha),
    workflow: provenance.workflow == null ? null : String(provenance.workflow),
    startedAt: input.startedAt,
    elapsedSeconds: Number(input.elapsedSeconds),
    concurrency: input.concurrency,
    retries: input.retries,
    checks: input.results.map((result) => ({
      script: result.script,
      status: result.ok ? 'passed' : (result.timedOut ? 'timeout' : 'failed'),
      attempts: result.attempts,
      seconds: Number(result.seconds),
    })),
  };
}

/** @param {unknown} value */
function asReport(value) {
  return value && typeof value === 'object' ? /** @type {any} */ (value) : null;
}

/**
 * Pick the latest attempt for each shard. A partial rerun can leave the old
 * artifact beside the new one; the newest attempt is the applicable evidence.
 * Ambiguity (two reports with the same shard and attempt) is an error rather
 * than an arbitrary JSON file order.
 *
 * @param {ReadonlyArray<unknown>} reports
 * @param {{currentAttempt?:number|null}} [options]
 * @returns {{selected:BrowserShardReport[], errors:string[]}}
 */
export function selectLatestShardReports(reports, { currentAttempt = null } = {}) {
  const errors = [];
  /** @type {Map<number, BrowserShardReport[]>} */
  const byShard = new Map();
  for (const raw of Array.isArray(reports) ? reports : []) {
    const report = asReport(raw);
    if (!report) { errors.push('a shard report is not an object'); continue; }
    const shard = asReport(report.shard);
    const index = Number(shard?.index);
    if (!shard || !Number.isInteger(index) || index < 1) {
      errors.push('a shard report has no numeric shard index/total');
      continue;
    }
    // In CI every report must state the attempt it belongs to. Missing, zero,
    // string and fractional values are refused rather than folded into
    // "attempt 0", which would let an unattributed report masquerade as older
    // evidence. Local runs (no GITHUB_RUN_ATTEMPT) keep the null form.
    const currentIsKnown = currentAttempt != null && Number.isInteger(currentAttempt) && currentAttempt > 0;
    if (currentIsKnown && (!Number.isInteger(report.runAttempt) || report.runAttempt < 1)) {
      errors.push(`shard ${index} has no valid run attempt; a CI report must state a positive integer attempt`);
      continue;
    }
    const attempt = report.runAttempt == null ? 0 : Number(report.runAttempt);
    if (!Number.isInteger(attempt) || attempt < 0) {
      errors.push(`shard ${index} has an invalid run attempt`);
      continue;
    }
    if (currentIsKnown && attempt > currentAttempt) {
      errors.push(`shard ${index} claims future run attempt ${attempt}; current attempt is ${currentAttempt}`);
      continue;
    }
    if (!byShard.has(index)) byShard.set(index, []);
    byShard.get(index).push(report);
  }

  const selected = [];
  for (const [index, entries] of [...byShard.entries()].sort((a, b) => a[0] - b[0])) {
    entries.sort((a, b) => {
      const attempt = (Number(b.runAttempt) || 0) - (Number(a.runAttempt) || 0);
      if (attempt) return attempt;
      return String(b.startedAt || '').localeCompare(String(a.startedAt || ''));
    });
    const latest = entries[0];
    const latestAttempt = Number(latest.runAttempt) || 0;
    const sameAttempt = entries.filter((entry) => (Number(entry.runAttempt) || 0) === latestAttempt);
    if (sameAttempt.length > 1) {
      errors.push(`shard ${index} has more than one report for attempt ${latestAttempt}`);
      continue;
    }
    selected.push(latest);
  }
  return { selected, errors };
}

/**
 * Validate the selected reports from every shard against the inventory.
 *
 * The returned `errors` are stable, human-readable sentences; empty means the
 * aggregate job may pass. `totalSeconds` sums the shards' measured wall clock,
 * which is the runner-time number Phase 1 records.
 *
 * @param {ReadonlyArray<unknown>} reports
 * @param {{inventory?:ReadonlyArray<{script:string}>, expectedShards?:number,
 *   runId?:string|null, headSha?:string|null, prHeadSha?:string|null,
 *   currentAttempt?:number|null, inventoryHash?:string}} [options]
 * @returns {{errors:string[], totalSeconds:number, shardSeconds:Array<{index:number,seconds:number,checks:number,attempt:number|null}>}}
 */
export function validateBrowserShardReports(reports, options = {}) {
  const inventory = options.inventory ?? BROWSER_CHECK_INVENTORY;
  const expectedShards = options.expectedShards ?? BROWSER_CHECK_SHARD_COUNT;
  const expectedHash = options.inventoryHash ?? browserInventoryFingerprint(inventory, expectedShards);
  const runId = options.runId ?? process.env.GITHUB_RUN_ID ?? null;
  const headSha = options.headSha ?? process.env.GITHUB_SHA ?? null;
  const prHeadSha = Object.prototype.hasOwnProperty.call(options, 'prHeadSha')
    ? options.prHeadSha
    : (process.env.OPENHYBRID_PR_HEAD_SHA ?? null);
  const currentAttempt = Object.prototype.hasOwnProperty.call(options, 'currentAttempt')
    ? options.currentAttempt
    : (Number.parseInt(process.env.GITHUB_RUN_ATTEMPT || '', 10) || null);
  const errors = [];
  /** @type {Map<string, number>} */
  const seenChecks = new Map();
  const seenShards = new Set();
  let totalSeconds = 0;
  /** @type {Array<{index:number,seconds:number,checks:number,attempt:number|null}>} */
  const shardSeconds = [];

  const { selected, errors: selectionErrors } = selectLatestShardReports(reports, { currentAttempt });
  errors.push(...selectionErrors);
  if (selected.length !== expectedShards) {
    errors.push(`expected ${expectedShards} shard reports, got ${selected.length}`);
    return { errors, totalSeconds, shardSeconds };
  }

  for (const report of selected) {
    if (report.kind !== BROWSER_REPORT_KIND) errors.push(`unknown report kind: ${String(report.kind)}`);
    if (report.version !== BROWSER_REPORT_VERSION) errors.push(`unknown report version: ${String(report.version)}`);
    if (report.inventoryTotal !== inventory.length) {
      errors.push(`report states ${String(report.inventoryTotal)} inventory checks; the inventory has ${inventory.length}`);
    }
    if (report.inventoryHash !== expectedHash) {
      errors.push(`report inventory hash ${String(report.inventoryHash)} does not match ${expectedHash}`);
    }
    if (runId && report.runId !== runId) {
      errors.push(`report run id ${String(report.runId)} does not match ${runId}`);
    }
    if (headSha && report.headSha !== headSha) {
      errors.push(`report head ${String(report.headSha)} does not match ${headSha}`);
    }
    // The checked-out commit of a pull_request run is the merge commit, so the
    // report also names the PR head the owner approved. Without this an
    // artifact from an older head could satisfy run/attempt provenance.
    if (prHeadSha && report.prHeadSha !== prHeadSha) {
      errors.push(`report PR head ${String(report.prHeadSha)} does not match ${prHeadSha}`);
    }

    const shard = asReport(report.shard);
    const index = Number(shard?.index);
    const total = Number(shard?.total);
    if (!shard || !Number.isInteger(index) || !Number.isInteger(total)) {
      errors.push('a shard report has no numeric shard index/total');
      continue;
    }
    if (total !== expectedShards) errors.push(`shard ${index} says the suite has ${total} shards, expected ${expectedShards}`);
    if (index < 1 || index > total) {
      errors.push(`shard index ${index} is outside 1..${total}`);
      continue;
    }
    if (seenShards.has(index)) {
      errors.push(`shard ${index} appears more than once`);
      continue;
    }
    seenShards.add(index);

    const checks = Array.isArray(report.checks) ? report.checks : [];
    if (!Array.isArray(report.checks)) errors.push(`shard ${index} has no checks array`);
    let expected = [];
    try {
      expected = checksForShard(index, total).map((entry) => entry.script);
    } catch (err) {
      errors.push(`shard ${index}: ${err instanceof Error ? err.message : String(err)}`);
    }
    const actual = checks.map((check) => String(check?.script ?? ''));
    if (actual.length !== expected.length || new Set(actual).size !== expected.length) {
      errors.push(`shard ${index} ran ${actual.length} checks; the plan assigns ${expected.length}`);
    }
    for (const [position, script] of actual.entries()) {
      if (!expected.includes(script)) {
        errors.push(`shard ${index} ran ${script || `check ${position}`}, which is not in its plan`);
      }
      const seen = seenChecks.get(script) || 0;
      if (seen) errors.push(`${script} ran more than once across shards`);
      seenChecks.set(script, seen + 1);
    }
    for (const script of expected) {
      if (!actual.includes(script)) errors.push(`shard ${index} did not run ${script}`);
    }

    for (const check of checks) {
      if (check?.status !== 'passed') {
        const state = check?.status === 'timeout' ? 'timed out' : 'failed';
        errors.push(`${String(check?.script || 'a check')} ${state} on shard ${index}`);
      }
    }

    const seconds = Number(report.elapsedSeconds);
    if (!Number.isFinite(seconds) || seconds < 0) errors.push(`shard ${index} has no measured elapsed time`);
    else {
      totalSeconds += seconds;
      shardSeconds.push({ index, seconds, checks: actual.length, attempt: report.runAttempt ?? null });
    }
  }

  for (let index = 1; index <= expectedShards; index++) {
    if (!seenShards.has(index)) errors.push(`shard ${index} report is missing`);
  }
  for (const entry of inventory) {
    if (!seenChecks.has(entry.script)) errors.push(`${entry.script} did not run on any shard`);
  }
  for (const [script, count] of seenChecks) {
    if (count === 1 && !inventory.some((entry) => entry.script === script)) {
      errors.push(`${script} ran but is not in the inventory`);
    }
  }

  shardSeconds.sort((a, b) => a.index - b.index);
  return { errors, totalSeconds, shardSeconds };
}
