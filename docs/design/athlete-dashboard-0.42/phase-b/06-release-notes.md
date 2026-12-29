# OpenHybrid 0.42.0 — Athlete Dashboard review candidate

*Draft release notes for independent review. Version 0.42.0 · Android
versionCode 1665 · schema v24 (unchanged). Not merged, tagged, deployed or
published.*

OpenHybrid 0.42.0 introduces the production Athlete Dashboard built on the
accepted A.3.1 preview direction and the 0.41.2 canonical calculation owners.
The experience is delivered behind a reversible device-local switch so classic
Home/Progress remain available as the lossless rollback path.

## Highlights

- **Today:** one real Training Brief decision, contextual workout artwork,
  readiness with Today vs 28-day baseline/freshness/confidence, last seven
  completed days, configurable performance indicators, upcoming training,
  recovery/load context, active-workout resume and honest empty/partial/stale/
  reduced states.
- **Analytics:** all nine areas — Overview, Strength, Load (ATL/CTL/TSB),
  F45 & Conditioning, Running, Recovery, Body, Motorsport and Consistency — with
  7D/30D/3M/1Y/All, 4/8/12/26/52 completed weeks and custom ranges,
  previous/next/latest, selectable series, interactive points, aligned dashed
  previous-period series, exact dates, absolute + optional percentage change,
  gaps/coverage/freshness, expandable method, accessible tables, point
  drilldown and back/focus restoration.
- **Strength:** separate observed performance and estimated 1RM; actual
  rep-specific goals lead with observed working sets at the required reps;
  estimated 1RM never satisfies an actual goal; 104.96 kg never rounds up to
  105 kg; lb targets round-trip; setup/convention comparability; PR/record
  timeline; interactive front/back muscle map with direct/indirect credits and
  accessible contributing-exercise table.
- **History:** five-item navigation adds History (`Home · Train · History ·
  Analytics · Plans`) in the new experience, opening the existing exact-record
  History overlay/calendar; Progress IDs/deep links preserved; four-tab
  alternative retained.
- **Personalisation & persistence:** configurable indicators (add/replace/hide/
  reorder), hide/reorder Today cards, actual + estimated goals, Today styles,
  artwork, navigation style, Studio 3 appearance/theme/accent link, explicit
  portable goals/layout export/restore with opt-in layout restore, reset that
  preserves training and goals. Additive `state.strengthGoals` and
  `settings.ui.dashboard` stay schema v24; legacy numeric `prGoals` preserved
  read-only as estimated 1RM.
- **Privacy/offline:** device-local layout excluded from general backups; map
  tile consent remains device-local; no backend, account, telemetry, remote
  font or remote media added; offline PWA/Android WebView contract preserved.

## Compatibility

Schema remains v24 with no destructive migration; existing history, plans,
routines, backups, maps consent, provider connections, calculation snapshots,
exercise catalogue and signing identity are unchanged. Older v24 backups remain
readable; backups without additive goals keep local goals on restore. Existing
99 browser checks and all earlier A.1–A.3.1 preview evidence are preserved; one
permanent production dashboard browser check is added (inventory 100).

## Verification and outstanding gates

See [`05-verification.md`](05-verification.md),
[`08-physical-device-checklist.md`](08-physical-device-checklist.md) and
[`09-limitations-register.md`](09-limitations-register.md). R0 reference
archive parity is blocked/unverified; physical Pixel 8 Pro acceptance, signed
in-place upgrade, live Garmin/Health Connect validation and store/publication
actions remain separate manual owner gates. Nothing is merged, deployed, tagged
or published by this candidate.
