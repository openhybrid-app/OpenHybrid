# OpenHybrid 0.41.1 — independent review corrections (R1–R4)

Baseline reviewed: `a20d95e0b35c608721550e4ddbdb9f7fce99c229` (PR #41).
This document records the three corrective items and the final verification
evidence. Version stays **0.41.1 / Android versionCode 1663**, schema **v24**,
Android signing identity unchanged.

## R1 — cadence source semantics and idempotence

**Defect reproduced before correction.** `normaliseFitCadenceEvidence` doubled
every running sample in `1..130` independently. With already-normalised running
samples and summaries:

| Input samples | Input aggregate | Before (defective) | After |
|---|---|---|---|
| `[110, 130, 131, 149]` | `avgCadence 130`, `maxCadence 149` | `[220, 260, 131, 149]`, `avgCadence 260`, `maxCadence 149` (impossible average > max) | `[110, 130, 131, 149]`, `avgCadence 130`, `maxCadence 149` |

**Correction.** Cadence conversion is now decided **once per recording** from
the original source field/metadata/context, never from a per-sample numeric
ceiling:

- `js/activities/cadence.js` resolves source units (`strides/min`, `steps/min`,
  `rpm`, `unknown`) and converts only running stride-rate evidence. Missing or
  unknown semantics are preserved conservatively. Explicit `steps/min` running
  data (including low cadence, walking intervals and recovery samples) is never
  doubled.
- FIT (`js/fit/fit-engine.js`) classifies standard FIT running record/session/
  lap cadence fields as stride cycles/min (strides/min), cycling as rpm and
  walking as steps/min, using the raw recorded sport/sub-sport as well as the
  resolved activity type. Fractional FIT cadence (`fractional_cadence` /
  `cadence256`) is combined at source before one conversion. Raw values stay on
  samples (`sourceCadence`) and summaries (`avgCadenceRaw`, `maxCadenceRaw`);
  repeated processing reuses raw values and is idempotent.
- Garmin JSON / legacy extractor (`js/garmin.js`) distinguishes explicit
  `*InStepsPerMinute` / `averageRunCadence` fields (already steps/min), FIT
  `avg_running_cadence` (strides/min), explicit unit metadata and ambiguous
  generic `avg_cadence` (unknown, preserved). Run projections carry
  `cadenceNormalization` and `cadenceUnit`; `storedRunCadence` never converts a
  marked normalised run twice.
- Legacy public-0.41.0 raw FIT recordings/runs without markers convert uniformly
  from the established legacy stride-rate source; new imports carry markers and
  are untouched on reload/restore/re-import. Backup sanitization preserves the
  marker, raw source sample values and raw lap cadence.
- Activity details, charts, laps, session recap, weekly analytics, running
  detail and metrics all consume the same normalised value/raw marker.

Regression coverage: `tests/cadence_semantics_r1.test.js` (independent
reproduction, mixed walking/running, low-cadence normalised sessions, raw
stride sources, zero/missing/fractional/invalid values, repeated processing,
legacy imports, backup sanitize/restore, Garmin JSON field semantics) plus
updated FIT/input tests.

## R2 — standard OpenStreetMap tile endpoint

The default provider and all consumers now use the exact current standard
endpoint required by <https://operations.osmfoundation.org/policies/tiles/>:

```
https://tile.openstreetmap.org/{z}/{x}/{y}.png
```

- `js/map/map-preferences.js` default provider has no `{s}` and no `subdomains`
  property; self-hosted same-origin templates remain supported.
- Route map, workout map and GPS live map only pass `subdomains` when a
  self-hosted provider defines them; Leaflet's legacy `abc` fallback is not
  injected for the standard provider.
- `index.html` CSP meta and `_headers` allow exactly
  `https://tile.openstreetmap.org` (wildcard and old Carto hosts removed).
- `index.html` sets `Referrer-Policy`/meta referrer to
  `strict-origin-when-cross-origin`; Android `MainActivity` appends
  `OpenHybrid/<version> (Android)` to the WebView User-Agent so app-initiated
  tile requests identify the application. Attribution, no-preload and normal
  browser caching remain unchanged; explicit consent/revocation/offline fallback
  are preserved.
- Real tiles verified on desktop gallery captures (host-only allowlist now exact
  `tile.openstreetmap.org`) and Android WebView CDP check.

Regression coverage: `tests/map_policy_and_consent_r2_r3.test.js` and
`scripts/map-route-browser-check.mjs` (request URLs must be exactly
`https://tile.openstreetmap.org/...`, no subdomain).

## R3 — device-local map tile consent

`settings.map.tileConsent` remains explicit, device-local permission and is
never portable:

- **Export boundaries:** complete JSON (`wrapExport`), archive backups
  (`writeBackupArchive`), manual/automatic/remote snapshots, pre-import
  snapshots and downloaded previous-import backups strip consent to `false`
  while preserving mode/overlay/template preferences.
- **Import/merge boundaries:** `sanitizeImportedStateDetailed` clears imported
  consent and reports it as device-local; `mergeMapPrefs`/`mergeStates` adopt
  portable interactive/overlay/template preferences into default gaps but keep
  only the local device consent; `restoreMapPrefsForDevice` runs after
  replace/merge restore, preserving existing local consent or revocation and
  keeping a fresh device unconsented.
- **Local installation, mirror and migration:** existing valid local consent
  survives normal boot (malformed values fail closed to `false`); the Android
  private same-device state mirror retains local consent for recovery and is
  not an import/export path; no schema migration is added.
- **Storage/preferences:** throwing/malformed preference objects and unavailable
  storage paths normalize conservatively to route-only/no consent;
  `normalizeImportedMapPrefs`/`writeMapPrefs`/`readMapPrefs` have explicit tests.
- **Portability audit:** program/routine/CSV exchanges do not contain map
  preferences; only full-state JSON/archive backups and the Android state mirror
  touch `settings.map`, all covered above.

Regression coverage: `tests/map_policy_and_consent_r2_r3.test.js`;
`scripts/map-route-browser-check.mjs` includes a restored/imported interactive
preference with `tileConsent:false` proving zero tile requests and no Leaflet
load until local consent, followed by exact-URL tile loading after consent.

## R4 — final verification

Final verification results, exact pushed SHA, CI checks and private Android
artifact identities are recorded in [`README.md`](README.md), PR #41 and the
developer handoff. Required commands: full `npm run verify`, cadence/map
regression tests, exact-host Chromium checks, `npm run browser:verify`, Android
Gradle/instrumentation/signed release/upgrade/WebView verification and all
applicable exact-head GitHub Actions. No merge, tag, deployment, store
publication or signing changes are part of this delivery.
