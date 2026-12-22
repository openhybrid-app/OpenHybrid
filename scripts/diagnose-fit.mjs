#!/usr/bin/env node
// Local-only privacy-safe FIT diagnostic command for real Garmin/other FIT files.
//
// Usage: npm run fit:diagnose -- <path/to/file.fit> [--json]
// Never uploads data, never prints file paths/names, identifiers, serials,
// coordinates, notes or raw message/title dumps.
import { readFile } from 'node:fs/promises';
import { diagnoseFitBytes, formatFitDiagnostic } from './lib/fit-diagnostic.mjs';

const args = process.argv.slice(2);
const help = args.includes('--help') || args.includes('-h');
if (help || !args.length) {
  console.log('Usage: npm run fit:diagnose -- <path/to/file.fit> [--json]');
  console.log('Local-only coverage diagnostic. Nothing is uploaded; identifiers, serials and coordinates are never printed.');
  process.exit(help ? 0 : 1);
}
const json = args.includes('--json');
const positional = args.filter((arg) => !arg.startsWith('--'));
if (positional.length !== 1) {
  console.error('Provide exactly one local FIT file: npm run fit:diagnose -- <path/to/file.fit> [--json]');
  process.exit(1);
}
let bytes;
try {
  bytes = await readFile(positional[0]);
} catch {
  console.error('Could not read the FIT file. No data was uploaded or printed.');
  process.exit(1);
}
let result;
try {
  result = await diagnoseFitBytes(bytes);
} catch {
  console.error('The FIT diagnostic could not be completed.');
  process.exit(1);
}
if (json) console.log(JSON.stringify(result, null, 2));
else console.log(formatFitDiagnostic(result));
process.exit(result.ok ? 0 : 1);
