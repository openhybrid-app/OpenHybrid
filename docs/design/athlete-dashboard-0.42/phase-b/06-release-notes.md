# OpenHybrid 0.42.0 — Athlete Dashboard review candidate (B.1.2 hardening)

> **Historical review draft:** final published release notes and verification
> are in [`docs/release-notes/0.42.0.md`](../../../release-notes/0.42.0.md) and
> the [release record](../../../release-0.42.0/README.md). The build was
> released as 0.42.0/1665 on 30 December 2026.

*Draft release notes prepared for independent review. Version 0.42.0 · Android
versionCode 1665 · schema v24 (unchanged).*

OpenHybrid 0.42.0 introduces the production Athlete Dashboard built on the
accepted A.3.1 preview direction and the 0.41.2 canonical calculation owners.
The experience is delivered behind a reversible device-local switch so classic
Home/Progress remain available as the lossless rollback path.

## Highlights

- **Today:** one real Training Brief decision with focused prescription/
  previous-performance context and Why sheet, contextual six-topic vector
  artwork, readiness with Today vs 28-day baseline/freshness/confidence, last
  seven completed days, configurable performance indicators, upcoming training,
  recovery/load context, active-workout resume and honest empty/partial/stale/
  reduced states.
- **Analytics:** all nine areas — Overview, Strength, Load (ATL/CTL/TSB),
  F45 & Conditioning, Running, Recovery, Body, Motorsport and Consistency — with
  7D/30D/3M/1Y/All, 4/8/12/26/52 completed weeks and custom ranges,
  previous/next/latest, selectable series, interactive points, aligned dashed
  previous-period series, exact dates, absolute + optional percentage change,
  gaps/coverage/freshness, expandable method, accessible tables, point
  drilldown and back/focus restoration. Charts re-render from measured width so
  axis labels stay readable (11–12 px rendered) with collision-filtered labels
  and gap-safe selection.
- **Strength (R1):** one selected-metric model keeps headline, comparison,
  chart, legend, readout and drilldown aligned. Actual observed working-set
  performance leads when an actual rep goal is selected; exact vs qualifying
  reps are labelled; estimated 1RM remains a separately labelled estimate and
  never satisfies or substitutes for an actual goal. Multiple actual/e1RM
  goals, kg/lb display units, setup/convention comparability, historical cutoff
  (no future evidence), canonical working-set extraction (warm-ups/partials/
  structured/double-count excluded) and PR/record timeline are covered. Muscle
  map front/back with direct/indirect credits and accessible table preserved.
- **History:** five-item navigation adds History (`Home · Train · History ·
  Analytics · Plans`) in the new experience, opening the existing exact-record
  History overlay/calendar; Progress IDs/deep links preserved; four-tab
  alternative retained.
- **Personalisation & persistence (R2/R3):** configurable indicators (add/
  replace/hide/reorder), hide/reorder Today cards, actual + estimated goals,
  Today styles, artwork, navigation style, Studio 3 appearance/theme/accent
  link, explicit portable goals/layout export/restore with opt-in layout
  restore, reset that preserves training and goals. Additive
  `state.strengthGoals` and `settings.ui.dashboard` stay schema v24; legacy
  numeric `prGoals` preserved read-only as estimated 1RM. Malformed/invalid/
  quarantined transfer payloads fail closed; empty goal replacement requires
  explicit confirmation; layout application claims are truthful; save failure/
  throw rolls back in-memory and persisted additive state atomically.
- **Default/introduction (R7):** fresh installs default to the New dashboard
  without an introduction; existing installations stay on Classic until a
  clear, dismissible, once-only introduction (Try New / Keep Classic / Escape);
  explicit preferences always win; active workouts/recordings defer the intro;
  classic remains immediately reversible; `/demo` uses New dashboard.
- **Caching/performance (R5):** dependency/revision cache keys replace
  full-state `JSON.stringify` on live state (WeakMap monotonic revision) and
  skip huge unrelated fields on detached states; inactive Analytics areas are
  lazily evaluated. 10-year synthetic initial load improved ~47% (2101.85 →
  1103.76 ms); cached/large-GPS repeats are <0.01 ms; bounded 2-base/4-analytics
  cache entries.
- **Privacy/offline:** device-local layout excluded from general backups; map
  tile consent stays device-local; no backend, account, telemetry, remote font
  or remote media added; offline PWA/Android WebView contract preserved;
  browser workflows assert zero external requests.
- **B.1.1 persistence hardening (R10):** `strengthGoals` missing ≠ `null`/
  malformed ≠ explicit `[]`. Missing (older v24) preserves local goals; `null`,
  wrong type and malformed/mixed arrays fail closed with accurate reasons
  (`goals-null`, `goals-not-array`, row reasons) on replace, portable restore,
  Android mirror/bridge recovery, rollback snapshot and merge; merge reports
  duplicates deterministically; explicit `[]` over local goals requires a
  dedicated confirmation; quota/save failures roll back atomically; legacy
  `prGoals` stays read-only estimated 1RM. Every restore/transfer/mirror/split/
  rollback boundary is covered by 7 permanent Node tests and a browser matrix.
- **B.1.1 Critical register (R11):** all **153 Critical** capabilities (144
  baseline + 9 Phase B) have stable ID, owner, production entry point, Classic
  and New availability, specific executable tests, evidence type, status and
  manual gate. **116** have direct next-dashboard workflow evidence and **37**
  formerly Classic-only capabilities have executable New-shell navigation/
  return verification (no inventory/file/static/generic evidence).
- **B.1.1 visual polish (R12):** 3×3 mobile/tablet Analytics category grid
  (9-column desktop) with full accessible/current names and 44 px targets;
  tighter grouped Strength Exercise/Goal/Metric controls without R1 regression;
  weekly strip explicit state/icon/total duration/`2×` multi-session badge,
  richer day sheet and accessible labels; chart remains in phone first view;
  gallery regenerated to **62 entries (53 screenshots + 9 sheets)**, 12 accents.
- **B.1.2 strict goal validation + test audit (R16/R17):** `normalizeStrengthGoals`
  type-checks primitive fields before `Number()`/`String()`/text cleaning.
  Booleans, arrays, objects, blank strings and malformed numeric inputs are
  quarantined with accurate reasons across general JSON replace/merge,
  portable restore/merge, archive/snapshot recovery, Android mirror/bridge,
  split storage, quota rollback and boot normalisation. Missing semantics
  (`weightKg` null/absent falling back to `weight`, estimated goals without
  reps, optional label/unit) and valid numeric strings remain supported; legacy
  `prGoals` stays read-only and byte-preserved. R17 corrected the R10 test's
  comma-operator tuples and audited all new dashboard tests for ineffective/
  tautological assertions (additional fixes in A.2/A.3/B1 persistence tests);
  corrected tests were proven to fail on `ec6a9c96` before the production fix
  and pass after, with full-state preservation assertions and a new browser
  malformed-primitive regression group.

## Compatibility

Schema remains v24 with no destructive migration; existing history, plans,
routines, backups, maps consent, provider connections, calculation snapshots,
exercise catalogue and signing identity are unchanged. Older v24 backups remain
readable; backups without additive goals keep local goals on restore. Existing
99 browser checks and earlier A.1–A.3.1 preview evidence are preserved; four
permanent production dashboard/navigation checks are added (production
dashboard, B.1 regression, new-dashboard-enabled critical workflows, B.1.1
new-navigation return) — **inventory 103**. Capability register covers **731
preserved + 35 new Phase B = 766** with real executable evidence for all **153
Critical** capabilities (144 baseline + 9 Phase B; see
`capability-register.json`).

## Verification and outstanding gates

See [`05-verification.md`](05-verification.md),
[`11-b1-correction-register.md`](11-b1-correction-register.md),
[`13-b11-correction-register.md`](13-b11-correction-register.md),
[`14-android-candidate-and-upgrades.md`](14-android-candidate-and-upgrades.md),
[`08-physical-device-checklist.md`](08-physical-device-checklist.md) and
[`09-limitations-register.md`](09-limitations-register.md). R0 reference
archive parity is blocked/unverified; physical Pixel 8 Pro acceptance, live
Garmin/Health Connect validation, public Android release publication and
store/publication actions remain separate manual owner gates. Private signed
Android 0.42.0/1665 candidate evidence and emulator upgrade/WebView checks are
recorded in [`14-android-candidate-and-upgrades.md`](14-android-candidate-and-upgrades.md);
nothing is merged, deployed, publicly tagged or published by this candidate.
