# Calculation integrity evidence (0.42.1)

0.42.1 changes presentation/navigation integration only; it does not modify
accepted mathematical definitions, persistence schema (v24), or canonical
owners. The full unit suite and regression browser suite are run against the
exact candidate head.

## Preserved golden and contract cases

| Contract | Evidence |
| --- | --- |
| Golden workout **2,502.5 kg / 60 working reps / 5 structured working-set equivalents** (or 6 ordinary sets), including 400 kg independent-side work and 640 kg structured drop | `tests/athlete_dashboard_b_production.test.js`, `tests/athlete_dashboard_b1_strength_integrity.test.js`, `tests/workout_volume_accounting.test.js`; live 0.42 production checks; remediation browser regression |
| Actual rep goals require qualifying observed sets; estimated 1RM/legacy `prGoals` separate and never substitute | `tests/athlete_dashboard_b1_strength_integrity.test.js`; B.1 R1 browser regression PASS; remediation unit/model untouched |
| R16 strict malformed-goal rejection (booleans/arrays/objects/blanks/malformed strings) | `tests/athlete_dashboard_b1_strength_goals_boundaries.test.js`, R16/R17; B.1 regression R10 PASS |
| 45-minute F45 at RPE 8 = **360 sRPE once**; mixed week **1,455 sRPE / 315 min / 6 sessions** | `tests/activity_accounting*.test.js`; `training-integrity-browser-check.mjs` |
| Unknown effort remains unknown (not zero); motorised distance separate from human-powered running | Same accounting tests + live 0.42 training-integrity checks; remediation New/legacy integration |
| Cadence semantics (FIT stride 84 → 168 steps/min once; source-aware, idempotent) | `tests/cadence*.test.js`; `running-analytics-check.mjs` |
| Historical setup/equipment isolation and comparable buckets | Strength model/records tests; B.1 strength integrity |
| Map consent device-local, excluded from backups; exact OpenStreetMap host only after consent | `tests/map-*`, `export-sanitize`, `backup-import`; map-route browser check; live 0.42 map acceptance |
| Backup integrity/atomic rollback; R10 null/malformed/empty goals fail closed | B.1 regression R10 PASS after hidden-Home render side-effect fix; no extra state writes from New-only rendering |
| Garmin/Health Connect deduplication and activity matching | `tests/garmin*`, `tests/activity*match*`, connected-services checks |
| Existing program/progression behaviour | Full Plans/progression tests and browser checks unchanged |
| **Independent-side exercises** | `tests/independent-side*`, `tests/athlete_dashboard_b1_strength_integrity.test.js` (L/R paired work scored without double counting; independent-side browser check) |
| **Running versus motorised separation** | `tests/activity_accounting*`, `tests/athlete_dashboard_b_production.test.js`, `training-integrity-browser-check.mjs` (motorised distance excluded from human-powered running aggregates) |
| **Cadence normalisation** | `tests/cadence*`, `js/analytics/running-*` owners; cadence/release browser checks |
| **Period comparisons & historical dates** | `tests/athlete_dashboard_0421_remediation.test.js` (6M 180-day previous window, anchored history, completed weeks); remediation browser check preserves exact dates across categories and into the Progress hub |
| **Backup, restore, merge & Android persistence** | `tests/backup*`, `tests/import*`, `tests/export*`, R10 regression browser group, Android instrumentation/mirror round-trip tests; signed 0.42.0→0.42.1 upgrade preserved seeded state mirror byte-for-byte |
| **Classic / New switching without data loss** | B.1 rollback/switch browser checks, hidden classic Home render side effects suppressed; state remaining identical in upgrade seeding |
| **Chart detail row contract** | `tests/athlete_dashboard_0421_remediation.test.js` inspects every chart point detail row across all nine Analytics areas and asserts non-empty `label`/`value` text with no `undefined` |

## New 0.42.1 range semantics tests

`tests/athlete_dashboard_0421_remediation.test.js` proves:

- `6M` is a rolling **180-day** window with equal-length previous period and
  anchored history (`anchorOffset: -1`), long label `Last 6 months`.
- Existing `30d` and completed `8w` windows retain exact dates/definitions.
- Primary range list is `1W 1M 3M 6M 1Y All Custom`; completed weeks remain the
  existing 4/8/12/26/52 definitions.
- Every Analytics chart point detail row exposes the label/value contract (no
  `undefined` rows in period detail dialogs).

## Android 0.42.1 workout-audit pass

A real API 36 Android WebView audit (see
[`android-workout-audit.md`](android-workout-audit.md)) verified the same
canonical owners without changing accounting definitions:

- Live working volume/sets, finish summary, History and Analytics agreed on the
  same session (1,060 kg / 4 working sets for barbell working + drop +
  dumbbell pair + bodyweight).
- Warm-up sets were excluded from working volume/sets; the drop row counted
  once; a 20 kg per-hand dumbbell pair for 10 reps contributed 400 kg; a
  bodyweight Push-Up for 15 reps added one working set and zero external
  tonnage; no fabricated weight field appeared for bodyweight-only work.
- Supersets/circuits started one rest only after the last member and updated
  group progress/completion in place; exercise substitution preserved completed
  work and updated stored order.
- Existing unit/Chromium golden checks for 2,502.5 kg / 60 reps / 5 structured
  working-set equivalents, independent sides, partial work and conditioning
  minutes remain unchanged and pass.

## Browser model integrity

`buildAthleteDashboard`/`buildAnalyticsModel` cache keys and pure models are
unchanged. New range changes flow through `resolveAnalyticsRange` only; legacy
detailed screens continue using their original canonical owners. The full
`npm run verify` and 104-check Chromium inventory results are recorded in
[`verification.md`](verification.md).
