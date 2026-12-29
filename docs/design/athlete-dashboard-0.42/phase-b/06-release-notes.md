# OpenHybrid 0.42.0 — Athlete Dashboard review candidate (B.1 corrections)

*Draft release notes for independent review. Version 0.42.0 · Android
versionCode 1665 · schema v24 (unchanged). Not merged, tagged, deployed or
published.*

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

## Compatibility

Schema remains v24 with no destructive migration; existing history, plans,
routines, backups, maps consent, provider connections, calculation snapshots,
exercise catalogue and signing identity are unchanged. Older v24 backups remain
readable; backups without additive goals keep local goals on restore. Existing
99 browser checks and earlier A.1–A.3.1 preview evidence are preserved; three
permanent production dashboard checks are added (production dashboard, B.1
regression, new-dashboard-enabled critical workflows) — **inventory 102**.
Capability register covers **731 preserved + 35 new Phase B = 766** with real
evidence for all 144 Critical capabilities (see `capability-register.json`).

## Verification and outstanding gates

See [`05-verification.md`](05-verification.md),
[`11-b1-correction-register.md`](11-b1-correction-register.md),
[`08-physical-device-checklist.md`](08-physical-device-checklist.md) and
[`09-limitations-register.md`](09-limitations-register.md). R0 reference
archive parity is blocked/unverified; physical Pixel 8 Pro acceptance, signed
in-place upgrade, live Garmin/Health Connect validation and store/publication
actions remain separate manual owner gates. Nothing is merged, deployed, tagged
or published by this candidate.
