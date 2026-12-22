// =============================================================================
// BROWSER RUNNER PROCESS CLEANUP
//
// A timed-out or crashed check must not leave Chromium competing with the
// retry. Two mechanisms are proved here:
//   1. The check is a process-group leader, so a group signal reaches ordinary
//      descendants.
//   2. Playwright's Chromium leads its own session (pgid == pid), which the
//      group signal cannot reach. It inherits the attempt's environment token,
//      and the sweep kills every process carrying it — including after the
//      check has exited and Chromium has been reparented.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import {
  CHECK_TOKEN_ENV, killMarkedProcesses, killProcessTree, processExists,
} from '../scripts/lib/process-tree.mjs';

function waitFor(predicate, timeoutMs = 5000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (predicate()) { resolve(); return; }
      if (Date.now() - started >= timeoutMs) { reject(new Error('timed out waiting for cleanup')); return; }
      setTimeout(tick, 50);
    };
    tick();
  });
}

function readPid(stream) {
  return new Promise((resolve, reject) => {
    let text = '';
    const timer = setTimeout(() => reject(new Error('child pid was not printed')), 5000);
    stream.on('data', (chunk) => {
      text += chunk.toString();
      const line = text.split(/\s+/).find((part) => /^\d+$/.test(part));
      if (!line) return;
      clearTimeout(timer);
      resolve(Number(line));
    });
  });
}

const skipOnWindows = { skip: process.platform === 'win32' };

test('killing a check process group also kills its long-lived descendants', async () => {
  const script = `
    const { spawn } = require('node:child_process');
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    console.log(child.pid);
    setInterval(() => {}, 1000);
  `;
  const parent = spawn(process.execPath, ['-e', script], {
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  try {
    const childPid = await readPid(parent.stdout);
    assert.equal(processExists(childPid), true, 'the descendant is running before cleanup');
    assert.equal(killProcessTree(parent), true);
    await waitFor(() => !processExists(childPid));
    assert.equal(processExists(childPid), false, 'the descendant is gone after the group kill');
  } finally {
    killProcessTree(parent);
  }
});

test('a browser that escaped the check process group is swept by its token', skipOnWindows, async () => {
  const token = `openhybrid-test-${randomUUID()}`;
  const script = `
    const { spawn } = require('node:child_process');
    // detached: true gives the browser its own session, exactly as Playwright
    // does for Chromium; the check exits immediately afterwards.
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
      detached: true, stdio: 'ignore',
    });
    console.log(child.pid);
    child.unref();
  `;
  const parent = spawn(process.execPath, ['-e', script], {
    env: { ...process.env, [CHECK_TOKEN_ENV]: token },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  let childPid = 0;
  try {
    childPid = await readPid(parent.stdout);
    await new Promise((resolve) => parent.on('close', resolve));
    assert.equal(processExists(childPid), true, 'the escaped browser outlives its check');
    // The check leader is gone, so the group signal cannot reach the browser.
    killProcessTree(parent);
    assert.equal(processExists(childPid), true, 'the group signal alone leaves the escaped browser alive');
    assert.equal(killProcessTree(parent, { token }), true, 'the token sweep delivers the signal');
    await waitFor(() => !processExists(childPid));
    assert.equal(processExists(childPid), false, 'the escaped browser is gone');
  } finally {
    if (token) killMarkedProcesses(token);
    killProcessTree(parent);
    if (childPid) {
      try { process.kill(childPid, 'SIGKILL'); } catch { /* already gone */ }
    }
  }
});

test('cleanup matches the exact token assignment, not a token substring', skipOnWindows, async () => {
  const tokenA = `openhybrid-test-${randomUUID()}`;
  const tokenB = `openhybrid-test-${randomUUID()}`;
  const spawnMarked = (token) => {
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
      detached: true, stdio: 'ignore', env: { ...process.env, [CHECK_TOKEN_ENV]: token },
    });
    child.unref();
    return child.pid;
  };
  const a = spawnMarked(tokenA);
  const b = spawnMarked(tokenB);
  const suffix = spawnMarked(`${tokenA}-suffix`);
  try {
    await waitFor(() => processExists(a) && processExists(b) && processExists(suffix));
    assert.equal(killMarkedProcesses(tokenA), true);
    await waitFor(() => !processExists(a));
    assert.equal(processExists(b), true, 'a concurrent attempt with another token must survive');
    assert.equal(processExists(suffix), true, 'a value containing the token is not the token assignment');
  } finally {
    killMarkedProcesses(tokenB);
    killMarkedProcesses(`${tokenA}-suffix`);
    for (const pid of [a, b, suffix]) {
      try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ }
    }
  }
});
