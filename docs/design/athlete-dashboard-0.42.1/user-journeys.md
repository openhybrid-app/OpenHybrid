# Real user journey results

All journeys use synthetic fixtures only and real Chromium interactions through
visible controls. The full 104-check inventory plus the new remediation script
run against the local app; the reported live 0.42.0 production checks remain
the baseline for unchanged owners. No internal function call is substituted for
a user action in the new remediation journeys (the final depth regression drives every detailed report through the visible
report links; real user actions are used for reviews, Progress hub, Settings,
History and Home journeys).

| # | Journey | Result | Evidence |
| --- | --- | --- | --- |
| 1 | Fresh installation and setup | PASS (existing onboarding/restore checks) | `onboarding-restore-browser-check.mjs`, `mandatory-sex-browser-check.mjs` |
| 2 | Existing athlete upgrading with extensive historical data | PASS (same-origin upgrade/offline + R10 backup matrix) | `m1-*`, `backup-import`, `b1-regression` |
| 3 | Start/complete scheduled strength session | PASS (New Today → cockpit → log → finish) | `b1-new-dashboard-workflows` group 1 |
| 4 | Start empty workout and add multiple exercises | PASS | `logger-release`, existing quick-start + workflow journeys |
| 5 | Edit previous sets / historical performance | PASS (History detail + edit/delete/Undo) | `b1-new-dashboard-workflows` group 2 |
| 6 | Leave active workout, inspect History, resume | PASS (History primary + resume CTA/notification return) | Remediation History group; production active resume |
| 7 | Complete session with warm-ups, supersets, L/R and structured drops | PASS | `set-row`, `superset`, `independent-side-effort`, calculation tests |
| 8 | Finish summary → History → Analytics totals | PASS | `finish-review`, calculation integrity, production golden checks |
| 9 | Log F45 class manually | PASS | `training-integrity-browser-check.mjs` |
| 10 | Import/edit Garmin HIIT recording | PASS | `training-integrity-browser-check.mjs` |
| 11 | Inspect GPS running activity | PASS | `active-run`, `map-route`, `activity-history` |
| 12 | Inspect maps, cadence, splits, dynamics | PASS | `map-route`, `running-analytics-check`, cadence/release checks |
| 13 | Inspect motocross/enduro activity | PASS (motorised separation + History detail; hub restored) | `training-integrity-browser-check.mjs`, remediation hub |
| 14 | Review recovery and historical physiology | PASS (New recovery area + full Recovery & load reports) | Remediation Analytics depth; `recovery-*` checks |
| 15 | Browse every exercise and historical performance | PASS (Library + canonical exercise detail reachable in New) | `library`, `exercise` checks; remediation context `exercise` |
| 16 | Create and inspect strength goals | PASS (R1 actual vs estimated semantics) | `b1-regression` R1, production personalisation |
| 17 | Inspect weekly, monthly and yearly reports | PASS (real Week/Month/Year owners inside New) | Remediation Analytics depth group + gallery |
| 18 | Record bodyweight, measurements and photos | PASS (Settings links open canonical Bodyweight/Measures/Photos in New) | Remediation Analytics depth + Settings; `photo`/`measures` checks |
| 19 | Create/edit/activate/navigate training program | PASS | `b1-new-dashboard-workflows` group 3; plans checks |
| 20 | Export, restore and merge backups | PASS | `b1-new-dashboard-workflows` group 4; R10 regression |
| 21 | Switch themes and dashboard configuration | PASS (Light/Dark/AMOLED, accents, 200% text, Personalise + classic modules) | Remediation layout/range/Home 200% checks; production themes |
| 22 | Navigate every primary destination with Android Back | PASS (History primary + Android Back + tab scroll memory) | Remediation History group; b1 navigation |
| 23 | Return from rest-timer notification | PASS (existing notification return path; no duplicate history) | Existing rest/notification checks + production active resume |
| 24 | Offline operation and process restart | PASS (precache, offline reload, demo isolation) | Existing offline/PWA checks; `precache:check` |
| 25 | Realistic multi-year athlete data | PASS (R5 cache/long history performance; desktop analytics) | `athlete_dashboard_b1_performance_cache`, `performance-baseline`, remediation layout |

## Friction points found and corrected during journeys

1. Primary History initially hid its Back button at list root but detail Back
   and Escape/Home still worked; updated regression tests now assert this
   intended tab model rather than clicking a hidden overlay Back.
2. Settings Profile → Bodyweight/Measures originally opened the generic Body
   summary; now opens the complete bodyweight edit/goal and measures/photos
   owners inside New.
3. Desktop At 1440 Home and Analytics headers were misaligned 31px because of
   `#view-home.v7-surface.active` padding specificity; corrected to common
   14px/40px gutters.
4. At 200% text the hero action pair clipped inside `overflow:hidden`; wrapping
   fixed it and a viewport-bounds assertion now protects it.
5. Re-tapping History previously stacked another overlay entry; now returns to
   list top with one entry.
6. Final visual review: Period detail dialog contributing records rendered
   `undefined` rows; fixed in the Overview bucket model and guarded by a unit
   test over every Analytics area/chart point.
7. Final visual review: wide chart values tables squeezed date columns; fixed by
   local horizontal scrolling at a 560px table min-width.
8. Final visual review: Recovery control half-row/8.6px label, clipped 320px
   point strip, mid-word 200% picker breaks, nested Settings search field,
   detached legacy report styling and edge-to-edge desktop History were
   corrected; each has a D gallery capture and the remediation browser check
   now asserts nine-area readability at 320/1440 plus picker/control behavior.
