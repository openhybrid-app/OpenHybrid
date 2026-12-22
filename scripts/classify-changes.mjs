// @ts-check
// =============================================================================
// CHANGE CLASSIFICATION CLI (scripts/classify-changes.mjs)
//
// Prints `true` when the diff between two commits is documentation-only and
// `false` otherwise. It exits 0 for a normal classification and for any
// fail-closed error; the workflow treats anything other than `true` as a full
// verification requirement. The aggregate job recomputes the same classification
// independently, so this output is advisory, never authoritative.
//
//   node scripts/classify-changes.mjs <baseSha> <headSha>
// =============================================================================
import { classifyGitDiff } from './lib/change-classification.mjs';

const [base, head] = process.argv.slice(2);
const result = classifyGitDiff(base || '', head || '');
console.error(`change classification: ${result.docsOnly ? 'docs-only' : 'full'} — ${result.reason}`);
console.log(result.docsOnly ? 'true' : 'false');
