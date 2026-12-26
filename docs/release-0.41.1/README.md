# OpenHybrid 0.41.1 — release record

**Status:** **released 27 December 2026** as **OpenHybrid 0.41.1 — Smarter
Workout Logging & Interactive Maps** (versionCode 1663, schema v24). Protected
PR #41 squash merge to `main` at
`6d028032751c94b6e9bddcae2c0c2f0d348eaaee` (approved head
`7ba34dae16fb3a70d0971f2284c8ff382e2bf674`; tree parity
`707bf922bf3ca7cf1c4935308ad4261ab1bd3a59`); annotated tag `v0.41.1` (tag object
`e8766091c8a206353422749c3e482e4aff26b2e7`); production web and signed GitHub
pre-release APK published from the verified release tree. Build id
**`bfc85cd3787b0`**, service-worker cache
**`openhybrid-v122-merge-he5aedd9fc4f7`**. See
[`docs/release-notes/0.41.1.md`](../release-notes/0.41.1.md) for the final
feature, verification and installation record. The sections below preserve the
independent-review delivery report and corrections that preceded the release.

## Delivered scope

### A — Structured volume & accounting
- `js/workout/canonical-volume.js` remains the single structured-tonnage owner
  (implement multiplier × per-side rep multiplier × countsExternal); the legacy
  accounting adapter delegates to it instead of duplicating factors.
- **Two golden workflows are now separately documented and tested**:
  - **A — ordinary live + Drop:** 20 kg × 10/leg lunge row plus the separate
    seeded `type: 'D'` row at 15 kg × 8/leg = two working sets; totals
    **2,502.5 kg / 6 working sets / 60 working reps** (1 warm-up = 480 kg
    excluded).
  - **B — canonical structured drop programming:** one `class: 'drop'` parent
    with two completed segments (20×10/leg + 15×8/leg = 640 kg) = one
    working-set equivalent; totals **2,502.5 kg / 5 working-set equivalents /
    60 working reps** (1 warm-up = 480 kg excluded).
- Per-exercise contributions: Barbell Bench 900 kg (2 sets, 9 reps), Dumbbell
  Bench 400 kg (1 set, 10 reps), Dumbbell One Arm Lunge 640 kg (2 sets ordinary
  vs 1 structured equivalent, 36 reps), Barbell Back Squat 562.5 kg (1 set,
  5 reps). Exact stored JSON, breakdown model and historical editing previews
  are in [`golden-volume-evidence.json`](golden-volume-evidence.json), generated
  by `scripts/release-0411-accounting-evidence.mjs` through production
  `stampCompletedSet` / `accountStrengthSets` functions.
- Editing the drop's second segment 8 → 9 reps/leg adds 30 kg (670 kg) and
  restoring returns 640 kg. Historical saved workouts preserve structured rows
  and never reinterpret stored ordinary type-D rows (no counting change was
  made to historical data; baseline already treated structured parents as one
  working-set equivalent). Partial independent-side work stays separate from
  working volume/set counts; warm-ups/assistance/body mass never inflate working
  volume.

### B — Confirmed logger defects
- **B1** Convention-preserving summaries (`20kg each × 10`, `20kg × 10/leg`;
  singular `1 rep`).
- **B2** Dependent summaries, active totals and per-exercise card
  volume/progress refresh immediately after typing, ticking and corrections.
- **B3** Independent row numbering by type (`W1/W2`, `S1/S2/S3`, plain `D`/`F`).
- **B4** Equipment-disambiguated rail names (`BB Bench Press`, `DB Bench Press`,
  `Incline DB Press`) with duplicate-block suffix support (`· B2`).
- **B5** Activation plan-start guard ignores legacy migration timestamps and
  explicit pre-activation dates while respecting real explicit start dates.
- **B6** Canonical renamed workout/exercise identities retained on Home
  overview/muscle surfaces.
- **B7** Count-aware grammar for sets/reps/exercises across touched logger,
  recap, completion, plan-calendar and Home/Train strings.
- **B8** Historical saved-workout editor labels recorded conventions
  (each/combined/assisted/bodyweight/added/band and per-side reps) and maps
  assisted edits to `assistKg`.
- **B9** First-ever session does not present the current session aggregate as a
  previous best; dated prior work remains visible.
- **B10** Drop-set seeding uses equipment-aware rounding and reports the actual
  rounded percentage (e.g. 20 kg → 15 kg = 25% lighter from a 20% target),
  never a false exact percentage.

### C — Logger UX refinements
- **Rest preferences:** independent warm-up tier vs working-set tiers and
  per-exercise override precedence is verified and explained in the UI; warm-up
  rest is configured separately in Settings → Timer alerts.
- **Configurable final-set rest:** new `suppressFinalSetRest` preference (default
  **On**) skips the unnecessary timer after the session's final remaining
  working set; turning it off restores the prior final-set context/timer.
  Warm-up and drop rows keep existing rest rules.
- **Multi-select picker:** add-mode staging tray with count, ordered list,
  reorder/remove/clear and one-save add of all chosen exercises; duplicate or
  already-logged selections refused; focus/list state retained across chip
  repaints; added exercises append to visual order.
- **Card/grid refinements:** per-card working volume, previous-session volume,
  progress bar, existing disclosures; aligned headers/rows across 320/390/412
  and 200% text; compact one-line card meta preserves the 390px first-set UX
  baseline.
- **Previous performance:** tapping the PREVIOUS cell on an untouched,
  uncompleted row fills it from the same prior set through the validated
  `previousValueFill` owner and persists without completing the set.
- **Rest dock:** advances next-set context before showing timer and publishes
  accessible remaining/total labels and progressbar values.
- **Volume explanations:** interactive per-exercise working-volume sheet in the
  active workout (jump to exercise) plus static explanations in Finish review,
  History recap and historical activity details, showing structured working-set
  equivalents, partial-side work and warm-up exclusions.
- **Structured segment rehydration fix:** reopening a logged structured row now
  reads both live (`w/r`) and canonical snapshot (`loadKg/reps`) segment fields
  so segment inputs are not blank and later saves cannot erase segment work.
- **Navigation/focus/empty state:** managed modals return focus; full-screen map
  Escape exits only the map; swipe Delete + accessible Undo remain covered by
  permanent Chromium checks; empty strength day has Add exercise and Start empty
  workout actions with a purpose-built card.

### D — Consent-gated interactive maps
- Default map mode is offline **Route only** with SVG outline; **Hidden**
  removes maps; **Interactive** requires one-time tile consent explaining that
  only map tiles are requested and the GPS track/sets/notes never leave the
  device.
- `js/map/map-preferences.js` owns modes/overlay/consent/self-hosted template
  sanitisation; CSP narrowed to the exact standard
  `https://tile.openstreetmap.org` endpoint (unused Carto CDN and legacy
  subdomain wildcard removed). The default provider uses
  `https://tile.openstreetmap.org/{z}/{x}/{y}.png` with app-identifying Android
  User-Agent and standard browser referrer; tile consent is device-local and
  never exported/imported across devices (see
  `independent-review-corrections.md`).
- `js/map/route-model.js` builds segments with pause/missing-fix/outlier breaks,
  cumulative distance, markers and pace/HR/elevation/speed overlay scales and
  legends; offline SVG supports overlay colouring.
- `js/map/route-map.js` lazily loads bundled local Leaflet only after consent,
  renders start/finish/distance markers, direction arrows, laps, reset and
  full-screen controls, overlay legends and chart-selection sync; tile errors
  fall back honestly to the offline outline.
- Settings → Data & backup → Maps & route privacy owns mode and revocation;
  live GPS, recap and activity maps share the same preferences. Light/dark
  tile presentation classes are verified.
- Real geographical map tiles were rendered successfully in Chromium gallery
  captures (OSM tiles after in-context consent) and in the Android WebView
  emulator check (4 real OSM tiles loaded with attribution/copyright link,
  zero horizontal overflow).

### E — Charts & cadence
- **E1** Chart geometry includes genuine zeros in non-zero domains, preserves
  missing values as breaks, clips plot geometry and clamps cursor/dots inside
  plot bounds.
- **E2** Recording-level source/semantics-aware cadence normalisation: standard
  FIT/raw stride-rate evidence converts once (84→168, including fractional
  cadence), steps/min running data (including low cadence, walking intervals
  and recovery) is never threshold-doubled, raw source values remain on samples
  and summaries, repeated processing/restore/re-import is idempotent, cycling
  RPM and walking cadence are untouched, unknown/ambiguous semantics stay
  conservative, and legacy raw FIT projections convert uniformly for
  display/chart/laps/analytics. Independent reproduction `[110,130,131,149]`
  with aggregate `130/149` remains unchanged after correction.
- **E3** Chart fields/geometry audited through Node and browser checks plus
  gallery captures at mobile/tablet/desktop dark/light/narrow.

### F — Exploratory defect review
- Fixed during verification: full-screen map Escape also triggered global Back
  navigation; route model accepted absurd paused GPS teleports; added exercises
  could appear at the top without an existing `liftOrder`; offline overlay
  controls were hidden in route-only mode; map rerenders refetched the local
  stream; logged structured segments rendered blank/re-saved empty; duplicate
  map preference write; Settings-to-default mismatch; contradictory final-set
  rest context; card progress/volume meta crowding the exercise name and
  pushing the first set past the 390px UX budget on Linux fonts (now rendered
  as a non-layout header strip plus inline meta).

### G — Catalogue revalidation & Android automation
- **5,718-exercise catalogue**: all 5,718 entries (163 core + 5,555 imported)
  classified; **0 external zero-volume risk**; **278 imported ambiguous entries**
  explicitly confirmation-flagged with conservative calculations (never zero);
  **185 reviewed instruction sets**, all complete technique; 300 complete
  authored technique entries overall. Full report:
  [`catalogue-audit.md`](catalogue-audit.md) and machine-readable exception
  register [`catalogue-exceptions.json`](catalogue-exceptions.json).
- **Android candidate (private, not published):**
  - `~/OpenHybrid-Private-Migration/candidate-0.41.1-1663/OpenHybrid-0.41.1.apk`
    — 4,948,913 bytes; SHA-256
    `6e138f2482c23da71577237c7fc6398a18c59b0f0b6ae3a2f9dd7a4b3e0a1811`.
  - `~/OpenHybrid-Private-Migration/candidate-0.41.1-1663/openhybrid-0.41.1-build1663.aab`
    — 5,950,465 bytes; SHA-256
    `c5ab6d0ea6256a854c92bc89a000fbe166103afa016dc05d522e19fb82bca5b5`.
  - Package `app.openhybrid.android`, versionName `0.41.1`, versionCode `1663`,
    targetSdk 36, non-debuggable, compiled Garmin bridge; certificate SHA-256
    `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  - Gradle unit/lint/debug/androidTest build and signed Garmin release
    APK/AAB build PASS; emulator instrumentation 29/29 PASS; signed in-place
    upgrade from public 0.41.0/1662 PASS preserving synthetic history/programs/
    preferences; WebView CDP logger + real OSM map check PASS (exact `tile.openstreetmap.org`
    requests, `OpenHybrid/0.41.1 (Android)` User-Agent, attribution and zero overflow). Private evidence
    in `~/OpenHybrid-Private-Migration/candidate-0.41.1-1663/evidence/`.

### H — Visual acceptance gallery
- [`gallery/index.html`](gallery/index.html) is the self-contained before/after
  comparison viewer; [`gallery/README.md`](gallery/README.md) documents it.
  - **Before:** public `main` 0.41.0 at `6feb8c88` (temporary baseline worktree).
  - **After:** 0.41.1 candidate.
  - 15 required views across mobile 390 dark/light, narrow 320 dark, tablet 820
    dark, desktop 1280 dark/light; all screenshots use deterministic synthetic
    data. Baseline feature gaps are marked honestly and show the closest prior
    surface rather than faking new UI.

## Independent review corrections (R1–R4)
- Full correction record and before/after evidence:
  [`independent-review-corrections.md`](independent-review-corrections.md).
- **R1:** removed per-sample threshold doubling; recording-level source
  semantics now drive stride→step conversion with idempotent raw markers and
  explicit regressions for `[110,130,131,149]` (before: avg 260/max 149; after:
  avg 130/max 149), mixed walking/running, fractional/zero/missing/invalid
  values, legacy imports and Garmin JSON field semantics (`tests/cadence_semantics_r1.test.js`).
- **R2:** exact standard OSM endpoint
  `https://tile.openstreetmap.org/{z}/{x}/{y}.png`; no `{s}`/subdomain
  fallback; exact-host CSP in `index.html`/`_headers`; Android WebView
  User-Agent identifies `OpenHybrid/<version> (Android)`; real tiles verified in
  desktop gallery captures and Android WebView.
- **R3:** map tile consent is device-local: stripped from every export/backup,
  import sanitizer clears consent, merge/restore preserve only local consent or
  revocation, fresh devices never inherit consent, malformed/unavailable
  storage fails closed; portable mode/overlay/template prefs survive where safe
  (`tests/map_policy_and_consent_r2_r3.test.js`, map browser check).
- **R4:** final verification, pushed SHA, CI and private Android artifact
  identities are recorded below and on PR #41.

## Verification record

- `npm run verify` — **PASS (exit 0)** — privacy check, typecheck, version `0.41.1`/1663, build-id `bfc85cd3787b0`, precache, workflow gates, theme guard, Studio evidence check, **4,811/4,811 Node tests** and smoke (final candidate run, exit 0).
  The safe-area fixture now pins the sticky band's containing block height so the
  inset assertions do not depend on rest-day empty-card copy height.
- Full `npm run browser:verify -- --concurrency=3` — **98 required checks** (including new permanent `scripts/map-route-browser-check.mjs` and `scripts/logger-release-browser-check.mjs`). Both new checks pass standalone; the complete 98-check inventory is verified on the exact-head GitHub CI PR run and the final local run; see the draft PR checks and final review response for exact durations/retries.
- Extra audits — `npm run contrast:audit` PASS (1,515 text runs measured at 390px across light, midnight, slate, forest and ember; P0/P1/P2 = 0/0/0); `npm run perf:baseline` PASS (first paint 112 ms online / 136 ms offline; bounded DOM; offline render; 30/30 legacy offline hydrations; cache upgrade); `npm run tap:map` PASS (65/65 origins reached, 443 taps probed, 128 declared, 0 defects).
- Exact-head CI — exact-head GitHub Actions results (Required verification aggregate: privacy, web static, three browser shards with 98 checks, Android verification; plus CodeQL/Semgrep security scanning and Dependency review) are recorded on the draft PR for the final commit; no merge or publication is performed.
- `npm run typecheck`, version check (`0.41.1`/`1663`), build-id
  (`bfc85cd3787b0`), precache, workflow gates, theme guard and privacy check —
  run through `npm run verify`.

## Not done / manual gates (not simulated)
- No merge, public tag, production deployment, Play Store publication or
  signing changes; PR remains draft for independent review.
- Physical Pixel 8 Pro/device acceptance, live Garmin Connect / Health Connect
  validation, and store/legal review remain separate maintainer gates.
- The Android WebView automation ran on the debug build (release WebView
  debugging intentionally disabled); release APK signing/version/upgrade
  identity was verified separately.
- 278 imported catalogue entries remain `requiresConfirmation` by design until
  an athlete confirms their loading convention; they do not silently drop work.
