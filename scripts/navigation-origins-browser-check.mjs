// Required, bounded navigation gate. The exhaustive per-control crawl remains
// a local audit; CI proves every declared live screen can actually be opened.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const directory = mkdtempSync(path.join(tmpdir(), 'openhybrid-navigation-'));
try {
  const script = fileURLToPath(new URL('./tap-map-browser-check.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [script, '--origins-only', '--required', `--report-dir=${directory}`], { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(directory, { recursive: true, force: true });
}
