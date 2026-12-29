> **A.3 recheck (2026-12-29):** `OpenHybrid-042-Reference.zip` is still not
> present at `~/Downloads/OpenHybrid-042-Reference.zip` or other searched
> owner-supplied locations, and the live preview URL still returns HTTP 401.
> A.3 visual parity against the new reference therefore remains **BLOCKED /
> UNVERIFIED**. A.1 captures and the older `OpenHybrid-Athlete-Dashboard.html`
> mockup remain historical before-context only and were **not** substituted for
> the missing root reference. See
> `docs/design/athlete-dashboard-0.42/phase-a3/01-reference-status.md`.

# Phase A.2 — reference availability and visual evidence

## 1. Reference input: missing → visual parity BLOCKED / unverified

| Requested input | Result |
|---|---|
| `OpenHybrid-042-Reference.zip` | **Not present** in the supplied upload folder (only the written task brief `OpenHybrid-042-OpenCode.md` was present), worktree, common download/document folders or temp search. |
| `https://openhybrid-studio-42-mx.blackbatch2.chatgpt.site/` | **HTTP 401** (ChatGPT sign-in required from this environment). |
| Preserved A.1 owner-supplied mockup (`docs/design/athlete-dashboard-0.42/reference/owner-mockup.html`) and A.1 captures (`docs/design/athlete-dashboard-0.42/previews/`) | Available as **historical before/reference context only**. It is the A.1 mockup, not the new A.2 reference. |

**Impact:** every new A.2 screen/interaction described in the written requirements
was implemented and tested, but **visual parity to the new A.2 reference could
not be inspected or verified**. No missing reference asset, screenshot or
comparison was fabricated. The preview deliberately preserves the approved
Studio visual language and tokens. **Owner action:** supply the archive (outside
the repository is fine) or an accessible reference capture, then rerun
`scripts/athlete-dashboard-042-a2-capture.mjs` and compare before treating visual
parity as accepted.

## 2. Evidence package

- **Indexed gallery:** [`previews/index.html`](previews/index.html) — before →
  after comparisons, historical A.1 before evidence, blocked A.2 reference slot,
  and grouped A.2 after captures by screen/state/theme/size.
- **Machine-readable manifest:** [`previews/manifest.json`](previews/manifest.json)
  — 68 A.2 PNG captures with file path, group, viewport size, fullPage/sheet flag,
  theme, state, description, synthetic-data flag and the reference-status block.
- **Generator:** `scripts/athlete-dashboard-042-a2-capture.mjs` (local server,
  real Chromium, no network, synthetic data only).
- **Preserved A.1 gallery:** [`../previews/index.html`](../previews/index.html)
  (64 captures from Phase A.1, linked as before context and not overwritten).

## 3. Capture coverage (68 A.2 PNGs, 33 MiB)

| Group | What is covered |
|---|---|
| Today | Performance, Athletic, Overview styles; five-item vs four-tab + prominent History; artwork off; Training Brief + provenance; desktop/mobile |
| Today · Themes | Studio dark, Light, AMOLED black, Light + custom accent `#ff5500`, 390/1440 |
| Today · States | active resume, reduced training, disabled modules, no plan, rest, missed, empty, partial, stale, unrated |
| Today · Mobile / Responsive | 320 / 390 / 412 / 768 / 1440; fixed bottom nav viewport capture; 200% text at 390 |
| History | full week view 1440 / 390 / 320 / Light; mixed planning current week; day sheet; planning day sheet 390 |
| Analytics | all nine areas — Overview, Strength + selected muscle/accessible table, Load, F45 & Conditioning, Running, Recovery, Body, Motorsport, Consistency; custom 21–27 Dec range; 12 completed weeks |
| Analytics · Mobile / Responsive | Overview at 320 / 390 / 412 / 768, Consistency 4W at 390, Strength 390 and 390 at 200% text |
| Analytics · Themes | Overview and Strength in Light theme |
| Analytics · States | gated Running module, empty range, Body partial/no measurements |
| Flows & Sheets | Training Brief→Why, Notification entry, active workout resume, Personalise sheet (1440/390), Settings gear, chart drilldown, readiness detail |

## 4. Visual validation performed

Real rendered PNGs were opened and inspected as images after the final code
changes (not merely generated). Key inspections and outcomes:

- **`a2-today-performance-1440.png` / `a2-today-athletic-1440.png`:** editorial
  hero with deterministic activity artwork, Training Brief with readiness/load/
  last-7 reasons, provenance grid (last recovery reading, last provider sync,
  sources, missing inputs), strip with state labels, three configurable metrics,
  preserved modules, honest unrated/unknown wording, no clipping at 1440.
- **`a2-today-four-light-390.png` / `a2-today-performance-390.png`:** narrow
  phone light/dark layouts; four-tab + History and five-item variants; cards
  stack cleanly; 200% text and 320 behavior checked by browser assertions and
  captures.
- **`a2-analytics-overview-1440.png`:** 12 completed weeks, equal previous
  comparison (e.g. `-2%`/`+8%`), interactive Training time chart with visible
  axes/ticks/legend/readout, readout values (known load/session count), all-values
  disclosure, sport mix and calculation/limitations; no overflow.
- **`a2-analytics-strength-1440.png`:** 122.5 kg est. 1RM (1-decimal precision),
  volume 24,540 kg / 48 sets, licensed front/back anatomy figures with heat,
  direct/indirect selected-muscle detail, contributing exercises, accessible
  table disclosure, interactive e1RM and volume charts, goals details.
- **`a2-analytics-load-1440.png`:** ATL/CTL overlay legend and values, separate
  TSB balance chart, coverage/baseline/recovery context, session contributions,
  truthful not-diagnosis/coverage wording.
- **`a2-analytics-running-1440.png`:** 72.0 km / 12 runs / 5:56 /km / HR / 84 spm
  / efficiency 2.49, best-effort and recorded-splits tables, other sports
  discoverable with separate units, maps/Running owner preservation note.
- **`a2-analytics-body-1440.png`:** 1Y bodyweight chart with visible gap markers
  (8 gaps, not zero), raw weigh-ins, measured-only waist/tape/body fat, no
  inferred composition or ETA.
- **Analytics mobile/light/Special states** were additionally validated by the
  browser script: 320/390/412/768/1440 and 200% text no document overflow,
  44px targets, light/AMOLED token application, empty/gated/partial states.

If later review finds any visual concern, use `previews/index.html#<capture-name>`
to inspect the full-resolution PNG directly.

## 5. Reference-related corrections/limitations

- The gallery's "Strength analytics" before slot uses the A.1 owner-mockup
  comparison to provide historical context only; it is **not** a new A.2
  reference.
- A.1 visual observations remain valid for the untouched A.1 preview; A.2 adds
  new visual surfaces (analytics hub, charts, muscle map, Today variants,
  navigation proposal switch) that have only been reviewed against the written
  requirements, Studio tokens/system rules and rendered self-review, not against
  the missing A.2 reference.
- No real athlete data, private screenshots, reference archive or remote assets
  are committed.
