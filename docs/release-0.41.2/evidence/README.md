# Machine-readable evidence — 0.41.2

Regenerate with `node scripts/release-0412-evidence.mjs`. All values are
synthetic and independent expected values are authored in the script.

| File | Contains |
| --- | --- |
| `golden-results.json` | 17 independent golden calculations: expected, actual, unit, derivation, pass |
| `mixed-week.json` | Mixed-week expected vs actual loads, modality minutes and session counts |
| `defect-reruns.json` | A1/A2/A3 reproduced before (0.41.1) vs corrected after values and pass flags |

`pass` is computed by the generator; the same scenarios are also pinned in
`tests/training_integrity_accounting.test.js`,
`tests/training_integrity_golden.test.js` and
`tests/training_integrity_synthetic.test.js`.
