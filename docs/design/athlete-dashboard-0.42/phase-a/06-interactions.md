# Phase A — interaction design, drill-downs and personalisation

The preview is deliberately **read-only**: it demonstrates hierarchy, drill-down depth and personalisation without mutating training data, starting sessions or writing storage. Where a production mutation exists, the preview names the preserved shipped surface instead of faking a control.

## 1. Interaction principles

- **Answer before detail.** Today leads with the single primary decision (Upper A / View workout), recovery context, last 7 days and three headline metrics. Week leads with training time/mix/load. Progress leads with one trend panel + strength goals/readiness + last 7 days. Everything else is below the fold or in sheets.
- **One primary action per screen.** Today hero has one filled CTA; sheets have one primary close/continue action; secondary actions are quiet text/ghost buttons.
- **Sheets/dialogs are real modal dialogs.** Native `<dialog>` with `aria-labelledby`, close button (44px), Escape/backdrop close, focus restoration to the triggering control (including after a re-render). On mobile the dialog fits within 96% width and scrolls inside (max 88dvh).
- **Charts are never image-only.** Every chart has `role="img"` + text summary; Progress/All-values sheets contain data tables; details/method disclosures explain calculation, limitations and units.
- **Honest empty/partial interactions.** Clicking missing data opens an explanation sheet (e.g. “No 5 km effort from recorded splits”), never a fabricated chart. Missing recovery rows show `—`/“No recent reading”; baseline states use explanatory copy.
- **No hidden destructive actions.** Preview activity sheet explicitly states edit/delete+Undo/repeat/share/rename remain in shipped History. Week review/History copy states ambiguous duplicates are flagged, never auto-merged.

## 2. Screen interaction map

| Screen / element | Interaction | Result / destination | Keyboard & focus |
| --- | --- | --- | --- |
| Header brand | Click | Today screen | Anchor/focus visible |
| Header tabs | Click | Home→Today, Progress→Progress; Train/Plans open “preserved production surface” sheet | 44px buttons; active `aria-current` |
| Avatar / Personalise | Click | Appearance & Home layout sheet (in-memory preview; real Studio 3 tokens/customize functions) | Dialog focus returns to avatar |
| A · Today / B · Week / C · Progress switch | Click/tap | Switches review screen and scrolls to top | `aria-pressed`; mobile full-width segmented control |
| Hero CTA | Click | Today: Train preserved sheet (production would open/start Train session); rest: Readiness sheet; empty: Plans preserved sheet | 48px teal primary |
| Readiness “Why N? ↗” | Click | Readiness detail sheet: score/band/confidence, all signal rows/state, changes, gaps, baseline/method caveat | Dialog; data table-like KV rows |
| Today week strip day | Click | Selects day + opens Day sheet (planned/rest + canonical sessions; click session → Activity sheet) | `aria-pressed`, full day aria-label; focus returns to that day |
| Today metric card (Rated load / Bench press / 5 km time) | Click | Navigates Progress with matching metric selected | Card aria-label includes value/unit/sub + “Open progress detail” |
| Today optional cards (insight/recovery/activity/PRs/muscle/endurance/balance/bodyweight/volume) | Click/row | Open relevant sheet (Briefing, Readiness, Activity, Records, Muscle, Running, Balance, Bodyweight) | Rows are ≥52px touch targets; not nested buttons |
| “Explore all analytics →” | Click | Progress screen | Text link with 44px min-height |
| Today “Open daily briefing” / insight card | Click | Briefing sheet with reasons/provenance/missing data | Escape/close returns to trigger |
| Week date prev/next/This week | Click | Rebuilds selected week model; date tag updates; default week is last completed Mon–Sun; “This week” jumps to current week | 44px icon buttons; disabled/hidden current link when already current |
| Week bar chart day | Click | Selects day + opens Day sheet | Bars are buttons with day/minutes aria-label; selected outline |
| Week Training time total / Training mix sessions | Click | Training time & mix sheet (modality table, sessions/minutes, separate units) / Week review sheet | Dialog |
| Week “Session load · How it adds up ↗” | Click | Load sheet listing rated sessions `minutes × RPE = pts`, unrated duration-only section, total, accounting/missing rules | Dialog |
| Week session/rest row | Click | Session row → Activity contribution sheet; rest/planned row → Day sheet | 52px rows, chevron |
| Week Unified history filters/search | Click/type | Filter by canonical category (present categories) and search title/category/source/notes; count updates; search keeps focus/caret | Filter chips `aria-pressed`; labelled search input |
| Week “Week review ↗” | Click | Week review sheet: totals, modality breakdown, balance, sources, data quality | Dialog |
| Progress metric switch (Rated load / Bench / 5 km) | Click | Switches chart, value, change text, ticks, table and method note instantly (no recompute) | `aria-pressed` segmented buttons |
| Progress range switch (7D/30D/3M/1Y/All) | Click | Rebuilds range model, chart buckets, goals/summary/More; keeps metric | `aria-pressed` |
| Progress “Custom…” | Click | Custom date range dialog; validates start≤end with `validateCustomRange`; invalid shows inline alert; apply updates label/chart | Dialog with labelled date inputs |
| Progress “All values ↗” / chart details summary | Click | All-values sheet (table + comparison + method/provenance) / inline `<details>` data table | Summary keyboard accessible; table scrolls horizontally |
| Progress Strength goal row | Click | Lift sheet: current/target e1RM, bar, best date, source bucket, recent record events, estimate caveat | 44px goal button |
| Progress Readiness / Last 7 days | Same as Today | Same components/sheets | Same |
| Progress More summary cells / rows | Click | Range summary sheet or dimension sheet: Running & conditioning, Motorsport, Muscle exposure, Bodyweight & goal, Recovery & load, Training balance, Records & data quality | 52px rows; method and missing-data copy |
| Activity sheet | Click session | Canonical facts, contribution metrics via category, missing evidence, limitations, completeness/confidence/origin, reconciliation/duplicate banner | Close button/Escape/backdrop; focus returns |
| Day sheet | Click day | Day facts + planned/rest + session list; session click swaps to Activity sheet | Dialog |
| Customise sheet | Click/toggle/reorder | Theme (Studio dark/Light/AMOLED black), surface neutral/tinted, 12 accents + custom HEX validation/apply; Home cards show/hide + move up/down + restore default using real `settings.ui.home`; Settings notice | Focus restored to changed control; checkboxes labelled; disabled move controls for pinned/first |
| Reset preview footer | Click | Resets scenario/screen/appearance/range/selection to defaults in memory | Button in footer |

## 3. Date-range selectors and historical comparison

- **Progress:** reuses `js/analytics/ranges.js` presets `7d`, `30d`, `3m`, `1y`, `all` and inclusive `custom` validated via `validateCustomRange`. Default is the shipped Progress default `30d` (or stored `settings.ui.progress.range`). The previous period is always `previousRange(range)` — equal length, ending the day before the current range; `all` has no previous comparison and says so. The footer shows current range and previous range (~30 Oct – 28 Nov 2026 for the default fixture).
- **Today “Last 7 days”:** seven completed calendar days ending yesterday (preview today Mon 28 Dec 2026 → Mon 21–Sun 27 Dec 2026), matching the mockup’s Monday-morning context and mixed-week golden numbers. It intentionally does not silently include an unfinished today or a partial current week.
- **Week:** defaults to the last completed Monday–Sunday week (21–27 Dec 2026 fixture); prev/next arrows browse weeks; “This week” jumps to the week containing today (28 Dec–3 Jan); day sheet shows planned/rest state from EffectiveDay and actual canonical sessions. All date math is calendar-key based (`addDaysISO`), not instants.
- **Comparison honesty:** completed ranges compare with equal-length previous range; any current calendar-week comparison in existing Progress/Home owners remains elapsed-matched; no comparison is shown when the previous window is missing (copy says so).
- **Fixture date:** preview pins `todayISO = 2026-12-28` (Monday) and timezone `Australia/Sydney` for deterministic synthetic fixtures. All model options accept injected today/tz; no real device date is used inside the model when options are passed.

## 4. Configurable dashboard cards

- **Reused preference owner:** `settings.ui.home` via `js/ui/customize.js`. `normalizeUi` sanitizes legacy orders; `orderedCards('home', state)` returns canonical order; `moveCard(settings, id, ±1, 'home')` enforces `HOME_PINNED_CARD = 'weekStrip'` at index 0; `setCardVisible(settings, 'home', id, visible)` toggles hidden; `resetSurface(settings, 'home')` restores defaults.
- **Card catalogue mapped to existing HOME_CARDS ids:** `weekStrip` (pinned weekly overview; hideable), `insight` (training intelligence/briefing), `recovery` (recovery details), `strengthWeek` (headline metric strip), `recentActivity`, `recentPRs`, `muscleMap`, `enduranceWeek`, `hybridBalance`, `bodyweight`, `volumeGuide`. No new card-id store is introduced.
- **Protected content:** Today decision/hero + Readiness are **not** hideable or reorderable; the weekly strip stays first when visible. `strengthWeek` visibility controls the metric strip; hiding `weekStrip` hides the strip without deleting data. Hidden cards never block deep links.
- **Below-fold only by default:** Today core matches mockup viewport; optional cards follow below the fold. Progress band preferences (`settings.ui.progress`) are not modified by this preview but remain preserved in production.
- **Settings & Profile:** preserved as-is in production; preview Personalise sheet stands in only for this isolated review artifact and explicitly says so.

## 5. Appearance and themes

- **Themes:** Studio dark (default), Light, AMOLED black; preview applies real `applyStudio3Tokens` from `js/theme/tokens.studio3.js`. Header/body/panel/border/text/accent tokens update; hero mountain artwork uses token-driven CSS custom properties so dark/light art palettes preserve contrast.
- **Accent options:** all 12 shipped Studio 3.0 accents (OpenHybrid Teal, Performance Blue, Violet, Sunset Orange, Crimson, Forest Green, Rose, Amber, Ice Blue, Indigo, Lime, Monochrome) plus custom HEX validated via `normalizeHexColor`; contact sheet `previews/accents-390.png` shows all 12. Accent drives selected controls, primary CTA, strength/readiness metrics and active nav; semantic status colours and data colours keep meaning across accents.
- **Surface styles:** neutral/tinted via Studio 3 appearance model.
- **Units:** model keeps kg/km/seconds/sRPE; view formats weight and distance according to settings units; no double conversion.

## 6. Responsive behaviour

| Width | Layout behaviour |
| --- | --- |
| **320px** | Header brand + synthetic data/avatar fit; nav fixed bottom with four items (safe-area padding, 44px+ targets); intro/tabs stack; hero full width (~227px min height) with mountain art; readiness ring + signals; metric cards stack with sparkline at right; week strip 7 compact columns; Week grid stacks; Progress chart/controls stack (metric switch full width; range switch + Custom on one row), goals/readiness stack; no horizontal overflow. Verified screenshots at 320×720 for Today/Week/Progress. |
| **390px** | Same single-column mobile layout; avatar visible for Personalise; Week bars + mix stack, session load below; Progress More rows stack; mockup parity phone viewport 390×844. |
| **412px** | Same mobile layout with extra breathing room; tested viewport 412×915. |
| **768px** | Two-column grid (`1fr 1fr` per mockup ≤950 / ≤750 stack threshold); tablet hero + readiness side by side; metric cards 3-up; Week 2-column (left stack, load right); Progress chart wide, goals + readiness 2-up. Tested 768×1024. |
| **1440px** | Centered max-width ~1180px (mockup); header horizontal; two-column Today hero/readiness, 7-day strip, 3 metric cards, 2-column optional cards; Week left stack/right session load + full-width unified history; Progress wide chart, goals/readiness 2-up, strip, More panel. Tested 1440×900 and full page. |
| **200% text** | At 390px with root font-size 200%: header wraps to two lines, title wraps, tab labels wrap within buttons, panels grow, no horizontal overflow (`scrollWidth === clientWidth`). Verified Today/Week/Progress. Production promotion must also test browser zoom/OS font scaling. |

Reduced motion: no transitions/animations in preview; CSS `prefers-reduced-motion` disables any. Touch targets: nav 48px min, buttons/links/filters 44px min, rows 52px. Charts can overflow-x inside a labelled wrapper instead of widening page.

## 7. Empty, partial and experienced states

| State | Today | Week | Progress |
| --- | --- | --- | --- |
| **Experienced (default)** | Planned Upper A hero; readiness 82 Ready (5 signals, high confidence); last 7 days six sessions; metrics 1,455 pts / 105 kg × 5 / 29:10; all cards populated | 21–27 Dec week: 6 sessions, 5h 15m, 1,455 pts (4 rated), mix Strength 115 / Conditioning 45 / Running 35 / Walking 30 / Motorsport 90; unified history rows/sources; no duplicates | 30D range: 22 sessions, 5,823 pts, chart, 3 strength goals, readiness, 5K 29:10, More populated |
| **Partial** | Planned Upper A still real; readiness ring `—`/Baseline (“Building your load baseline — no score yet”); Sleep/HRV/Resting HR show `—`; no weigh-in card; F45 unrated (3 rated / 3 unrated, load 1,095) | Same completed mixed week but lower load due unrated F45; honest source rows | Range has data but no weight entries; charts show null gaps; More rows say No weigh-ins / missing zones unavailable |
| **Stale signals** | Readiness `—`, status “Not up to date”; stale device readings excluded; Last 7 days/metrics still real | Real week data | Same stale readiness; other analytics real |
| **Empty** | “No plan yet” / “Start training” hero with art + CTA Choose a plan; readiness `—` Baseline with missing signals; no strip cards (off/rest); metrics 0/—; optional cards with honest empty copy | Empty week bars at zero, Training mix empty, Session load lists rest/no activity, Unified history empty message | 0 sessions/load/time; chart empty state explaining no rated load; goals empty “No lift targets set”; readiness baseline; More rows empty/0 with honest notes; bodyweight no weigh-ins |

## 8. Accessibility notes and promotion checks

- Semantic `<main>`, `<header>`, `<nav>`, sections with `aria-labelledby`, heading hierarchy h1→h2→h3; icon-only buttons have aria-labels; `aria-pressed` on toggles (tabs switch uses buttons; not fake tabs).
- Dialogs use native modal focus trap; close on Escape/backdrop; focus return to original trigger (or re-rendered equivalent via lookup). When multiple sheets stack by replacement, last trigger context is preserved reasonably; production promotion should use the existing `js/ui/modal-stack.js` contract for formal back-stack semantics.
- Charts have `role="img"`/accessible label + data tables; sparklines are decorative/aria-hidden inside labelled cards except signal sparklines with generic “Recent trend” role img (production should include signal trend summary text).
- Colour not sole carrier: statuses include Unrated/Unknown/Baseline/Not available labels; provenance includes text; modality chips include labels.
- Screen-reader live updates on day/filter/search changes are conveyed by re-render and focus restoration; production promotion should add a polite live region announcing result counts (existing app has `#weekPanelStatus`/toast patterns).
- Open review questions for maintainers: (1) confirm four production tabs vs mockup’s five visual items; (2) confirm “Last 7 days” = completed days ending yesterday vs rolling including today; (3) confirm default Week = last completed week on Monday mornings; (4) confirm whether the 3-up home metric strip should stay fixed or be configurable via Studio 3 `settings.studio3.home.metrics`/`settings.ui.home`; (5) decide how compact below-fold optional modules appear in production Home vs a dedicated dashboard scroll; (6) address owner observations in 04-metric-inventory §8 before promotion.
