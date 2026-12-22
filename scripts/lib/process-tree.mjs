// @ts-check
// =============================================================================
// PROCESS TREE CLEANUP
//
// A browser check is spawned as the leader of its own process group. Playwright
// starts Chromium from that check, but Chromium puts itself in a NEW session
// (observed: pgid == its own pid), so signalling the check's group alone leaves
// the browser alive. The browser does inherit the check's environment, so the
// runner also stamps a unique token into each attempt and sweeps every process
// carrying it. This is what stops an orphaned Chromium from competing with the
// timeout retry and with later checks.
//
// This helper is deliberately small and dependency-free so the cleanup contract
// can be tested without a real browser.
// =============================================================================
import { spawnSync } from 'node:child_process';

export const CHECK_TOKEN_ENV = 'OPENHYBRID_BROWSER_TOKEN';

/**
 * Kill every process whose environment carries the per-check token. POSIX only:
 * `ps eww` prints the environment, including for Chromium's own session.
 * Never throws: cleanup must not mask the original failure.
 *
 * @param {string|null|undefined} token
 * @param {{signal?:NodeJS.Signals}} [options]
 * @returns {boolean} true when a signal was delivered
 */
export function killMarkedProcesses(token, { signal = 'SIGKILL' } = {}) {
  if (!token || process.platform === 'win32') return false;
  const result = spawnSync('ps', ['eww', '-A'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0 || typeof result.stdout !== 'string') return false;
  const marker = `${CHECK_TOKEN_ENV}=${token}`;
  let killed = false;
  for (const line of result.stdout.split('\n')) {
    const start = line.indexOf(marker);
    if (start < 0) continue;
    // Match the exact environment assignment, not a token substring. A
    // concurrent attempt with another token, or a variable whose value merely
    // contains this token, must survive the sweep.
    const before = start === 0 ? ' ' : line[start - 1];
    const after = line[start + marker.length] ?? ' ';
    if (!/\s/.test(before) || !/\s/.test(after)) continue;
    const pid = Number.parseInt(line.trim().split(/\s+/)[0], 10);
    if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) continue;
    try {
      process.kill(pid, signal);
      killed = true;
    } catch {
      // The process may have exited between `ps` and the signal.
    }
  }
  return killed;
}

/**
 * Kill one spawned check, its process group and any token-marked browser that
 * escaped into its own session. Never throws.
 *
 * @param {import('node:child_process').ChildProcess|null|undefined} child
 * @param {{signal?:NodeJS.Signals, token?:string|null}} [options]
 * @returns {boolean} true when a signal was delivered
 */
export function killProcessTree(child, { signal = 'SIGKILL', token = null } = {}) {
  let delivered = false;
  const pid = Number(child?.pid);
  if (Number.isInteger(pid) && pid > 0) {
    if (process.platform === 'win32') {
      const result = spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
      delivered = result.status === 0;
    } else {
      try {
        process.kill(-pid, signal);
        delivered = true;
      } catch (error) {
        // ESRCH means the group is already gone; anything else (notably EPERM)
        // still gets the direct-child fallback below.
        if (/** @type {any} */ (error)?.code !== 'ESRCH') {
          try { child.kill(signal); delivered = true; } catch { /* already gone */ }
        }
      }
    }
  }
  // Chromium ignores the group signal because it leads its own session. The
  // token is the only link left once the check has exited and the browser has
  // been reparented to launchd/init.
  if (token) delivered = killMarkedProcesses(token, { signal }) || delivered;
  return delivered;
}

/**
 * Whether a pid still exists. Used by the cleanup regression test; a zombie is
 * still "existing" until its parent reaps it, so callers should poll briefly.
 * @param {number} pid
 */
export function processExists(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
