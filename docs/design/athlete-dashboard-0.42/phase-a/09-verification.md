# Phase A — verification record

*All verification below was run in the dedicated worktree on branch `opencode/athlete-dashboard-0.42` based on verified 0.41.2 corrections head `915f62d0`. No production runtime file was modified; the only code additions are the isolated preview, a capture script, preview tests and documentation.*

## 1. Commands and results

| Command | Result | Notes |
| --- | --- | --- |
| `npm run verify` | **PASS** | `privacy:check` (0 findings), `typecheck` (`tsc -p jsconfig.json`), `version:check` (0.41.2 / 1664 unchanged), `build-id:check` (`b61dfcad01131`), `precache:check` (sw.js up to date), `workflow:check`, `theme:guard` (1311 legacy literals, no file above ceiling), `studio3:evidence:check` (24 images / 8.02 MiB budget / 110 links), `npm test` — **4,862 tests passed, 0 failed**, `smoke` OK. |
| `node --test tests/athlete_dashboard_preview.test.js` | **PASS** | 12/12 preview tests: mixed week 1,455 sRPE / 315 min / 6 sessions counted once; Today decision/facts; missing effort unknown not zero; F45 360 sRPE once / 45 conditioning min / 0 running min / 0 strength volume; Enduro motorised distance null human distance / physiology retained; readiness experienced/partial/stale/empty; partial data honest; range + equal-length previous; week navigation; existing `settings.ui.home` layout reuse; 730-day long-history immutability/performance; precache/index exclusion. |
| `node scripts/athlete-dashboard-042-capture.mjs` | **PASS** | 57 captured assets: 57 manifest entries, 0 missing files, 7.0 MiB total under `docs/design/athlete-dashboard-0.42/previews/` (7 reference, 15 responsive viewport + 3 full-page, 5 light, 6 state, 2 text-200, 1 black, 12 accent crops + contact sheet, 1 custom accent, 4 side-by-side comparisons). |
| Preview Chromium smoke (scripted Playwright run) | **PASS** | All 4 scenarios × 3 screens load with no console errors/page errors and no horizontal overflow at 390px; all drill-down sheets open and close (briefing, readiness, activity contribution, day, load, mix, week review, all values, lift, all 7 More kinds, custom range, personalise); filters/search/custom range/theme/accent/custom-colour/card toggles/reorder/reset work; focus returns to readiness trigger on Escape; **zero external network requests**; **localStorage unchanged (0 entries)** across all scenario/screen loads. |
| Responsive overflow checks | **PASS** | Today/Week/Progress at 320×720, 390×844, 412×915, 768×1024, 1440×900: `scrollWidth === clientWidth` (no horizontal overflow). |
| 200% text checks | **PASS** | 390px Today/Week/Progress with 200% root font-size: no horizontal overflow; header wraps, title/tabs wrap, content remains reachable. Screenshots saved: `text200-today-390.png`, `text200-progress-390.png`. |
| Zero external requests / no storage write | **PASS** | Playwright `request` listener recorded only `127.0.0.1`; `localStorage.length` remained 0 before/after loads and interactions. All assets local (`css/tokens.css`, favicon, local modules). |
| Performance benchmark (Node) | **PASS** | 26-week/143-session fixture model build ~65–110 ms; 730-day/553-session long-history fixture ~180–210 ms (asserted `< 3000 ms` in test) with state byte-identical before/after. Preview caches model per scenario/range/week/UI key and reuses for screen/metric/day changes. |
| `npm run browser:verify` / `npm run preflight` | **Not run** | Production code/runtime/precache are unchanged, so the shipped 99-check browser suite and release/Android gates are not claimed here. Preview verification used the dedicated Playwright smoke + capture above. Production promotion must run full preflight and Android/release gates. |
| Android unit/lint/instrumentation, device/live Garmin/Health Connect | **Not run** | Explicitly out of scope for Phase A; remain human/CI release gates and are never simulated as done. |

## 2. Preview test contract coverage (`tests/athlete_dashboard_preview.test.js`)

1. Mixed week canonical accounting: 6 sessions, 4 rated, 2 unrated, **1,455 sRPE**, **315 min**, Strength 115 / Conditioning 45 / Running 35 / Walking 30 / Motorsport 90; week label 21–27 Dec 2026; Sunday rest; state unchanged.
2. Today decision: `ready`, Upper A, 6 exercises/~60 min, primary intent `start-today-workout`, 6 preview exercises, Bench card 105 kg × 5, 5K 29:10.
3. Unrated Walk/Enduro: duration kept, `rated:false`, `load:0`; Enduro motorised, human distance null, recorded distance 38 km.
4. F45 activity detail: included once, 360 sRPE, 45 conditioning minutes, 0 running/strength minutes, moderate confidence, missing sensor evidence, subtype label.
5. Enduro detail: 90 motorised minutes, 0 running minutes, recordedDistanceM 38000, human distanceM null, motorised limitation, avgHR 151.
6. Readiness states: experienced score with 5 signals/high confidence & 68 ms HRV; partial baseline building with no score & “No recent reading”; stale “Not up to date” with no score; empty no plan, zero sessions/load/goals/bodyweight.
7. Partial: no weigh-ins; unrated F45; 3 rated / 3 unrated; load 1,095.
8. Progress: 30d range 2026-11-29…2026-12-28, previous equal-length 30d ending 2026-11-28; load/bench/5K series data; 3 strength goals; balance data; muscles; manual + Garmin/FIT sources.
9. Previous week navigation: 14–20 Dec 2026, 5 sessions, prev/next starts, rest Sunday.
10. `settings.ui.home` reuse: hide `insight`, move `recentActivity` up, model `cardLayout` equals filtered `orderedCards('home')`, `weekStrip` pinned first, no new store.
11. 730-day synthetic history: >400 sessions, immutable read, model build <3000 ms.
12. Isolation: `computeRequiredAssets()` includes no `prototype/` or `athlete-dashboard` asset; shipped `index.html` contains no reference to the preview.

## 3. Visual validation

Rendered screenshots were opened and inspected for:

- Today / Week / Progress at 1440 desktop (including full-page below-fold content), 768 tablet and 390 mobile; 320 Today/Week/Progress automated overflow check plus 320 captures;
- light mode Today 1440/390, Progress 390/1440, Week 1440;
- AMOLED black Today 1440;
- partial, empty and stale states Today/Week/Progress;
- 200% text Today/Progress at 390;
- 12 accent crops + contact sheet + custom accent sample;
- side-by-side comparisons against the approved mockup at Today 390 and 1440, Week 1440 and Progress 1440;
- every drill-down sheet content and close/focus behaviour through the scripted browser smoke.

Visual comparison findings, intentional differences and remaining review questions are in [`08-visual-comparison.md`](08-visual-comparison.md) and [`06-interactions.md`](06-interactions.md).

## 4. Privacy / isolation verification

- Preview only imports pure modules under `js/` for calculation (no production mutation/import from `js/app.js`/storage). It does not read or write localStorage/IndexedDB/network and contains no real athlete data, credentials, personal paths, GPS coordinates, photos or licensed media.
- Synthetic fixture generates deterministic fictional data at runtime; no persisted JSON fixture with personal data is added.
- Reference mockup copy was sanitised (synthetic first name/avatar initial and “Sample data” label) and contains no external URLs/assets beyond its inline SVG favicon; the live reference URL requires sign-in and returned HTTP 401.
- `docs/` and `prototype/` are outside the staged production allowlist and module graph; `npm run precache:check` and `build-id:check` are unchanged and pass; preview test confirms no precache asset/reference.
- No production route, action intent, destination, schema migration, settings key, version mirror or build identifier was changed.

## 5. Review gate / known limitations

- **Stop here for independent visual and architectural review before replacing production screens.** This branch does not merge, deploy, tag or publish. Draft PR only.
- The live reference site required ChatGPT sign-in; visual comparison used the owner-supplied HTML mockup file. If the live site has additional interactions/states, they were not available to inspect.
- Preview is read-only; production logger/edit/delete/repeat/share/check-in/plan-editor flows remain in their existing screens and were not functionally exercised here.
- Existing owner observations for promotion review are listed in [`04-metric-inventory.md`](04-metric-inventory.md) §8 (completeness denominator, e1RM display rounding, legacy Home inline fields, running-detail real-clock `isCurrentWeek`, muscle week-start global).
- Production promotion will need destination registry entries/action intents if new UI controls are introduced, settings registry entries if any additive preference is approved, full `npm run preflight` + real-Chromium/Android/release gates, and physical-device/live-provider checks per AGENTS.md.
