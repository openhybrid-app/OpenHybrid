# Phase A.1 — verification record

*All verification below was run in the dedicated worktree on branch
`opencode/athlete-dashboard-0.42`, rebased onto public `main` `fb284d36`
(OpenHybrid 0.41.2 — Training Intelligence, Calculation Integrity & Unified
Activity Accounting, PR #43 squash merge). No production runtime, screen,
navigation register, schema, service-worker, precache or version file was
modified; all changes are isolated preview, tests, capture/browser scripts and
documentation.*

## 1. Commands and results

| Command | Result | Notes |
| --- | --- | --- |
| `npm run verify` | **PASS** | `privacy:check` tree clean 0 findings; `typecheck` (`tsc -p jsconfig.json`) pass; `version:check` openHybrid 0.41.2 / Android versionCode 1664 unchanged; `build-id:check` `b61dfcad01131` up to date; `precache:check` `sw.js` up to date; `workflow:check` verified; `theme:guard` 1311 legacy literals, no file above ceiling; `studio3:evidence:check` 24 committed images / 8.02 MiB of 10.00 MiB budget / 23 markdown files / 110 local links passed; `npm test` **4,882 tests passed, 0 failed**; `npm run smoke` **SMOKE OK**. |
| `node --test tests/athlete_dashboard_preview.test.js tests/athlete_dashboard_corrections.test.js` | **PASS** | **32/32 tests** (12 existing preview contract tests updated for configurable indicators/goals + 20 new Phase A.1 correction tests), ~2.36 s. |
| `node scripts/athlete-dashboard-042-browser-check.mjs` | **PASS** | **10/10 real-Chromium check groups, 0 console/page errors**: all six scenarios × three screens; R1 date-derived weekdays/month-year boundary; R2 unrated/partial load coverage and no `0 pts`; R3 goal achieved/not-achieved semantics + goal sheet; R4 replace/add/hide/reorder indicators + Progress chart switches + storage untouched; R5 mixed morning-walk/planned Upper A Week + day sheet; R6 nine expanded analytical modules + disclosures + zero overflow; R7 sleep `7h 48m`, compact readiness height (≤240px; measured ~223.2px at 390), History access, clean labels/themes; responsive overflow at 320/390/412/768/1440 and 200% text; zero external requests and localStorage 0. |
| `node scripts/athlete-dashboard-042-capture.mjs` | **PASS** | **64 captures** under `docs/design/athlete-dashboard-0.42/previews/` (8.6 MiB total) + regenerated `manifest.json` and indexed `previews/index.html` gallery; includes 7 reference mockup captures, 15 responsive viewport + 3 full-page + module-open captures, 5 light, 1 black, 12 accent crops + contact sheet, custom accent, 2 text-200, 4 side-by-side comparisons, 5 partial/empty/stale states, 3 planning/unrated-by-screen + day-sheet/module evidence (counts overlap by screen: 64 total). |
| `npm run browser:verify` / `npm run preflight` | **Not run** | Production runtime/precache were unchanged, so the shipped 99-check production browser suite and release/Android gates are not claimed here. Preview verification used the dedicated Playwright script/capture above. Production promotion must run full `npm run preflight`. |
| Android unit/lint/instrumentation, physical device, live Garmin/Health Connect, store publication | **Not run** | Explicitly out of scope for Phase A.1 and remain human/CI release gates; never simulated as done. |
| Exact-head CI (draft PR #44) | **See §6** | Pushed exact head; report actual GitHub check results there after publish. No merge/deploy/tag. |

## 2. Phase A.1 independent regression coverage

`tests/athlete_dashboard_corrections.test.js` (20 tests):

1. **R1** rolling seven completed days derived for every weekday and excluding today; explicit `model.calendar` rolling/current/previous semantics.
2. **R1** month, year and leap boundaries; historical selected week; non-Monday week start date-derived labels.
3. **R1** Australia/Sydney DST end (5 Apr 2026) and start (4 Oct 2026): seven unique dates, no duplicate/missing days, real weekday labels.
4. **R1** Sunday-start preference (`weekStartDay='sun'`) gets Sunday calendar week and date-derived labels.
5. **R2** wholly unrated week (`unrated` fixture): canonical total stays 0 internally but UI model displays `Unknown`/`Load unknown`, 0 of 6 rated, 6 unrated, no measured-zero day/total; F45/walk/enduro preserve duration/unrated flags.
6. **R2** mixed partial 7-day totals (`1,095 pts known`, 3 of 6 rated · 3 unrated) and same-day rated run + unrated walk (`175 pts known`, 1 of 2 rated).
7. **R2** Progress unrated 7D chart empty with `Load unknown`/null gaps; 30D partial coverage; comparisons and tolerance/reason never show `0.00×`/zero; conditioning HR-zone minutes do not leak from motorised physiology; sleep consistency `h m ± m`.
8. **R3** independent actual/estimated goals: `Bench press 120 kg × 5` Not achieved despite 122.5 kg e1RM; `Squat 140 kg × 5` achieved by observed set; `Bench press 140 kg estimated 1RM` estimated goal.
9. **R3** e1RM-only state (130×1 only → >120 e1RM) stays not achieved; observed 120×5 set flips actual goal to achieved 100%.
10. **R3** legacy numeric `prGoals` preserved as estimated-1RM targets (`130/170/70`, canonical names, no reps).
11. **R4** configurable indicator order/add/hide/replace across all ten kinds; lift Squat card; goal card; Progress dynamic chart order (no fixed bench/5K); cycling fixture/chart; catalog/options.
12. **R4** empty scenario unavailable indicators stay documented `—`/No data/empty goal; empty indicator list respected; cycling card works when a cycling session is in the 7-day window.
13. **R5** planning fixture: Morning walk + planned Upper A same day, day remains `planned` with pending count/outcome not completed.
14. **R5** multi-session day, recorded-only day, completed plan plus extra recorded activity, rest day.
15. **R5** missed, moved (current week Mon→Tue), skipped and genuine substituted (`Goblet Squat` replaces `Barbell Back Squat`) states.
16. **R6** nine analytical module IDs, metrics/comparisons/disclosures/partial flags, fixture values (goal statuses, best efforts, conditioning HR unavailable, sleep h+m, ATL/CTL/TSB, body fat not recorded, motorised distance, plan adherence 92%), range changes.
17. **R6** partial/empty module states (recovery/body empty in partial; all nine empty with missing disclosures in empty; unknown plan adherence).
18. **R6** source-scan evidence: canonical owner imports present; no hardcoded `'Barbell Bench Press'` or `fiveK` metric path in the model.
19. **R7** sleep `7h 48m` formatting/helper/readiness/recovery module; stale formatted `h m`.
20. **R7** no concept prefixes in model/app production-intended labels; History button/action present; calendar labels explicit.

Existing `tests/athlete_dashboard_preview.test.js` (12 tests) still verifies
golden mixed week 1,455 sRPE / 315 min / 6 sessions counted once, Today decision
facts, F45/Enduro attribution, unknown effort not zero, readiness states,
partial data, equal-length range comparison/dynamic chart metrics, week
navigation, `settings.ui.home` layout reuse, 730-day immutability/performance
(build ~240–270 ms, asserted <3000 ms) and precache/index exclusion.

## 3. Visual validation performed

Regenerated screenshots were opened and inspected as rendered images (not just
generated files) after the final code changes:

- **Today:** `today-390` (compact readiness ~223px, `7h 48m`, History header,
  plain tabs, artwork preserved), `today-320` (no overlap/overflow),
  `light-today-390` (light tokens/artwork/contrast), `unrated-today-390` and
  `unrated-today-1440-full` (Unknown load card/briefing reason, recovery card,
  no measured zero; load-balance reason updated).
- **Week:** `planning-week-1440` (Morning walk recorded row + planned Upper A
  row same day; Session load `Unknown` + coverage; current-week chip),
  `planning-day-sheet-390` (Recorded sessions / Planned sessions sections,
  Planned state, Unknown load coverage; layout readable at 390 with 200%-safe
  wrapping), `unrated-week-1440` (all unrated rows, `Load unknown`, coverage).
- **Progress:** `progress-390` (coverage sub-copy, partial-period label,
  configured chart switches), `progress-320` (controls wrap without overflow),
  `progress-1440-full` (goals with type chips, 6 goals, nine module summaries
  with partial badges, More rows fixed conditioning HR zone availability),
  `progress-module-open-390` (expanded Strength module, partial-period callout,
  metric cards, disclosure flow), `compare-progress-1440` (reference vs preview).
- **Other states/themes/evidence:** light/black/accent captures regenerated;
  browser check verified light/dark/black at 390 and no overflow; reference
  side-by-side comparisons regenerated for Today 390/1440, Week 1440, Progress
  1440; indexed gallery `previews/index.html` provides grouped navigation to all
  64 captures.

Automated visual assertions additionally cover: no horizontal overflow at
320/390/412/768/1440 for Today/Week/Progress and at 390 with 200% root text
(including all nine Progress modules expanded), mobile readiness height ≤240px,
History button visibility/activation, and no text `0 pts` in unrated views.

## 4. Privacy / isolation verification

- `npm run privacy:check` passed with 0 findings; pre-push privacy hook validated
  commit metadata/messages/trees/content before publishing; no real athlete
  data, credentials, GPS routes, photos, device serials, personal paths or
  licensed media were added.
- Synthetic fixtures are deterministic runtime data only; reference mockup copy
  remains the sanitized owner-supplied HTML with no external assets/URLs.
- Preview code remains outside the staged production allowlist and precache
  graph; `build-id:check` and `precache:check` unchanged and passed; preview test
  confirms no `prototype/`/`athlete-dashboard` asset in precache or shipped
  `index.html`.
- Browser check confirms zero external network requests and localStorage length
  0 before/after loads/interactions.
- No production destination/action intent, schema migration, settings key,
  version mirror, service worker, build identifier or production CSS/JS changed.

## 5. Review gate / known limitations

- **Stop here for independent review before Phase B.** The branch remains open
  as draft PR #44; no merge, deployment, tag or publication.
- Remaining limitations, unavailable metrics, additive persistence proposals
  and owner observations are in [`11-remaining-limitations.md`](11-remaining-limitations.md);
  proposed production stages are in [`12-production-sequence.md`](12-production-sequence.md);
  requirement-by-requirement corrections/evidence are in
  [`10-correction-register.md`](10-correction-register.md).
- Live mockup URL still requires ChatGPT sign-in (HTTP 401); owner-supplied HTML
  was used. Production browser/preflight/Android/live-provider gates remain
  pending for any future production promotion.

## 6. Exact-head CI

Push the Phase A.1 commit to draft PR #44 and record exact-head GitHub check
results here before requesting review. No merge is performed from this branch.
