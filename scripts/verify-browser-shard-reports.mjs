// =============================================================================
// VERIFY BROWSER SHARD REPORTS
//
// Runs in the aggregate CI job after downloading every shard report. Fails when
// a required check is missing, duplicated, ran on the wrong shard, failed or
// timed out, so a green aggregate result means the WHOLE inventory ran.
//
//   node scripts/verify-browser-shard-reports.mjs browser-reports/shard-*-attempt-*.json
// =============================================================================
import { readFileSync } from 'node:fs';
import { validateBrowserShardReports } from './lib/browser-check-report.mjs';

const files = process.argv.slice(2);
if (!files.length) {
  console.error('usage: node scripts/verify-browser-shard-reports.mjs <report.json>…');
  process.exit(2);
}

const reports = [];
for (const file of files) {
  try {
    reports.push(JSON.parse(readFileSync(file, 'utf8')));
  } catch (err) {
    console.error(`browser shard reports — cannot read ${file}: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(2);
  }
}

const { errors, totalSeconds, shardSeconds } = validateBrowserShardReports(reports);
if (shardSeconds.length) {
  console.log('Browser shard reports:');
  for (const shard of shardSeconds) {
    console.log(`  shard ${shard.index}: ${shard.checks} checks in ${shard.seconds.toFixed(1)}s (attempt ${shard.attempt ?? 'local'})`);
  }
  console.log(`  sum of shard wall clocks (browser runner time): ${totalSeconds.toFixed(1)}s`);
  console.log(`  longest shard (browser critical path, excluding setup): ${Math.max(...shardSeconds.map(shard => shard.seconds)).toFixed(1)}s`);
}
if (errors.length) {
  console.error(`\nBrowser shard verification FAILED (${errors.length}):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
console.log('Browser shard verification OK — every required check ran exactly once and passed.');
