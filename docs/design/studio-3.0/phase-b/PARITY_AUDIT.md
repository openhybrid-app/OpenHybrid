# Studio 3.0 Phase B — Functional parity audit & traceability

**Scope:** compare the shipped **OpenHybrid 0.39.0** application surface with the
consolidated **OpenHybrid Performance (B+)** Phase B prototype. This is a design
prototype audit, not an implementation claim. No production file, schema,
calculation or destination registry was changed.

**Production reference:** `js/navigation/destinations.js` at baseline 0.39.0
declares **129 destinations**: **114 live** (4 bottom tabs, 5 train/program
faces, 55 screens, 50 sheets), **11 declared orphans** and **4 aliases**. The
prototype reproduces the product's purpose and hierarchy; it does not claim that
every legacy leaf/sheet is already rebuilt.

**Prototype inventory:** 24 full screens (5 core + 19 extended incl. component
kit), 10 active-workout scenarios, 6 Home athlete states, 5 honest empty states,
and shared sheets/menus/dialogs/toasts. Interaction and state evidence lives in
`docs/design/studio-3.0/phase-b/`.

Status key:
- **Covered** — same user job/decision is represented in B+ with an interactive
  prototype flow and synthetic data.
- **Consolidated** — multiple production leaves are intentionally grouped into
  one B+ screen or sheet; destination/deep-link preservation is a Phase 4C task.
- **Partial** — the B+ screen/flow exists but a production control, data path or
  edge case is not represented yet.
- **Not in prototype** — production capability deliberately left for Phase 4C
  or outside this design pass.

---

## 1. Traceability matrix by product area

| # | 0.39.0 production area / destinations & controls | B+ location & component | B+ prototype behaviour | Status | Implementation milestone / gap |
|---|---|---|---|---|---|
| 1 | **Shell & navigation** — 4 bottom tabs (`home`, `train`, `progress`, `plans`), desktop sidebar, Settings/Profile roots, module gates (`running`, `fasting`, `health`, `recovery`, `hybridTraining`), 50 sheets | `pf-topbar`, `pf-dock`, `pf-rail` (expand/collapse), `pf-focusbar` for focused flows; secondary rail links History, Recovery, Library, Settings | Mobile bottom dock; tablet icon rail (760–979); desktop expanded rail ≥1180 with working collapse/expand; aria-current on active destination; keyboard focus rings; 44px targets | Covered (shell) / Partial (gates) | **M1/M2** — bind to `js/navigation/destinations.js` and module switches; preserve back/route contracts; Android hardware Back and real module-gated destinations are not simulated here |
| 2 | **Home** — greeting, Today/planned session, Recovery/readiness entry, Daily check-in, week strip, weekly performance, recent history, PRs, coach/insight actions, quick start, notifications | Core `home` (`pf-home-grid`): greeting, relationship-aware state chip, readiness arc + drivers + trend, Today card with exercise list, week strip + legend, Coaching card, Weekly performance tiles + sparklines, Recent activity & records | Start workout, preview, today menu (swap/reschedule/skip/empty), readiness explanation sheet, day-tile sheet, check-in entry, performance metric deep-links; 6 states: populated, empty, rest, deload, missed, returning | Covered / Consolidated | **M2** — production Home deep links (`recovery-score`, `training-status`, `progress/*` aliases) must remain mapped; notification badge and exact Home module layout switches are not in prototype |
| 3 | **Train** — landing, Today card, Quick start (strength, run, conditioning, mobility), routine folders/categories, saved routines, preview, recent workouts, library entry, quick-run and routine sheets | Core `train`: Today scheduled/rest card, quick-start tiles, saved routines with favourites filter, live routine preview, recent workouts, favourite exercises, library link | Routine select, favourite, filter, details sheet, start routine (Upper → logger, Long Run → live run), quick-start sheets, mobility/conditioning previews | Covered (landing) / Partial (builder) | **M2/M3** — routine create/edit, folder/category sheets, quick-run setup and past-session sheet are preview/toast stubs; integrate existing routine storage and exercise picker |
| 4 | **Active workout** — cockpit logger: exercise rail, suggested/previous load, weight/reps inputs, RIR chips, Log set, rest timer, set table, notes/cues, finish, settings/swaps, exercise info, rest alerts | Core `active` (`pf-activebar`, `pf-exrail`, logger form, ledger, coach notes, summary/queue sidebar, sticky `pf-restbar`) | 10 scenarios: normal, long (8 exercises), superset + partner rest, unilateral L/R, bodyweight + warm-up, RPE/optional effort, paused, completed, edited + skipped, focus mode; log/edit/skip set, rest +/−/skip/alerts, session note, focus mode, leave/finish confirmation | Covered (core loop) / Partial (advanced logging) | **M3** — wire real session persistence, real clock, plate calculator, drop sets/AMRAP/time-based holds, per-set notes, exercise swap/picker, equipment profiles, and autosave/resume. Prototype uses synthetic session memory only |
| 5 | **Workout completion & review** — finish sheet/session recap, effort/mood, notes, save/edit/discard, PR highlight, share entry | Extended `finish` and `share`: review stats, PR banner, exercise breakdown, mood chips, note field; Share Studio live card (Minimal/Stat/Split), dark/light card, formats, privacy toggle defaults, save/copy/native actions | Mood select, save → Home, discard dialog, edit/share navigation; template/format/background/toggles; save loading state; copy caption/toast | Covered / Partial | **M3/M5** — persist review fields; generate a real image export and use platform share; production `sheet/finish` and `sheet/share-studio` inputs must be preserved |
| 6 | **Progress analytics** — hub + strength/PR/volume/metric detail, muscle load, set effort, bodyweight, measures, weekly/monthly/year reviews, recovery & load, running/metrics, projections, fasting, hybrid score compatibility | Core `progress`: period rail (4W/12W/6M/1Y/Custom), metric tabs, KPI tiles with sparklines, inspectable chart, muscle focus + body map, PR table tabs, endurance card/tiles, honest conditioning empty state; extended `recovery-metric` | Period/metric switching, custom date-range sheet, chart keyboard inspection/readout, records group switch, drilldown to exercise/metric/history, empty state when no data | Consolidated / Partial | **M4** — map every production Progress leaf and deep link into this information architecture (or preserve dedicated leaves where needed); build projections/fasting/reviews/measures/bodyweight/conditioning-history screens; replace synthetic series with existing calculations. No new calculation is introduced in Phase B |
| 7 | **Plans** — programme home, browse/discover, plan detail/editor, calendar, schedule sheet, routine management, move-day, create plan, filters, lighter week | Core `plans` + extended `program-editor`: programme head, timeline (8/16 week with phases incl. custom/deload), week agenda, month calendar + legend, selected day detail, adherence ring, milestones, program menu, switch/discover sheets, editor tabs Phases/Schedule/Routines | Switch 8↔16-week programme, discover/use programme, week/month calendar, select day, reschedule Long Run, preview day sheet, add/remove/edit phases and durations, schedule template, routine favourites/reorder, save/discard | Covered / Partial | **M2/M4** — connect to production programme storage and all calendar/edit destinations (`plans/detail`, `editor`, `calendar`, filters, routine folder/category); only December 2026 synthetic calendar is represented; drag/drop and exercise-level program editing are not built |
| 8 | **History & activity detail** — `history/activities`, `history/day`, `history/detail`, `history/edit`, strength/running detail, past session sheets | Extended `history` (search/filter/master–detail), `strength-detail`, `running-detail` | Search + discipline filter, mobile row → detail, desktop master–detail, strength set breakdown/PR/notes/muscle focus, running synthetic route + splits + conditions, delete confirmation, edit/share menus, import FIT preview | Covered (representative) / Partial | **M5** — bind to real record IDs and all activity types; current strength detail renders upper/lower representative set tables; deleted-activity undo bar is a toast prototype only; history edit sheet and day sheet need implementation |
| 9 | **Running / live GPS** — quick run sheet, run logger, GPS/pace/splits/laps/audio, finish | Extended `run-live`: locally drawn synthetic route, live elapsed/distance/pace/HR/status, pause/resume, lap, audio toggle, finish/close dialogs, stats + recent splits | Timer ticks only when unfrozen/unpaused; pause freezes, lap appends split, finish confirmation → running detail, 320px fit | Covered (UI) / Partial (sensors) | **M5** — no real location, GPS accuracy, sensors, audio or Android foreground-service behaviour is simulated; connect production `sheet/quick-run`/`sheet/run-logger` and persistence later |
| 10 | **Exercise Library & detail** — `train/library`, `train/exercise`, library filters, exercise options, add-exercise, swap | Extended `library` + `exercise-detail`: search, category tabs, equipment select, favourites, desktop preview panel; detail tabs Overview/History/Technique with chart, cues, body map | Search/filter/clear, select preview, favourite, open guide; 12 realistic synthetic exercises sampled from 5,718 catalogue; tabs/chart keyboard, add-to-workout toast | Covered / Partial | **M5** — full 5,718 catalogue, media/illustrations and licensed content are not bundled in the prototype; wire to existing catalogue and history calculations |
| 11 | **Recovery & check-in** — recovery dashboard, metric detail, all metrics, recovery performance, training load, device permissions, daily check-in | Extended `recovery`, `recovery-metric`, `checkin` | Readiness arc, drivers, 7-day chart, metric cards → tabbed 14-day metric chart (HRV/RHR/Sleep/Load), sync toast, no-data empty state; check-in ratings, soreness areas, notes, validation, saved toast | Covered (design) / Partial (integration) | **M5** — integrate real Health Connect/permission flows and existing readiness/check-in data; some production recovery leaves/metrics and subjective fields are not represented; check-in prototype state is session memory, not persisted |
| 12 | **Settings / Profile** — settings root + 7-category directory, 12 canonical leaves, Profile editor, equipment/units/look/modules/timers/reminders/plan & schedule, diagnostics | Extended `settings`, `profile` | Profile editor requires explicit male/female selection (no default), units, goal, body details; Settings groups profile/connected/backup, units/week/RIR/rest switches, theme/text size, component kit, about, destructive reset confirmation | Consolidated / Partial | **M6** — implement every Settings category/destination from the production registry; current prototype demonstrates the visual system and key preferences, not the full settings tree; theme switch is live; text size is represented by system scaling |
| 13 | **Connected apps / data & backup** — Health Connect fields, Garmin API key/connect, activity matching, FIT import, diagnostics, backup/restore/export, WebDAV, storage diagnostics, reset | Extended `connected`, `backup` | Health Connect read-only field switches + sync spinner; Garmin key setup sheet; disconnect; FIT import preview; backup password validation/loading; restore preview + merge/replace with destructive confirmation; WebDAV setup; unencrypted-export warning; reset dialog | Covered (flow) / Partial (security I/O) | **M6** — real encryption, Android Keystore sealing, file I/O, restore validation/merge, Undo and backup history remain Phase 4C; nothing is uploaded and no real credentials are used |
| 14 | **Onboarding / restore entry** — new athlete welcome, explicit required sex, units/goal, restore from backup, demo | Extended `onboarding` (3 steps) | New profile → step 2 (name, required sex with no default, units, goal) → validation blocks missing name/sex → step 3 summary → Home; Restore links to backup; demo enters populated Home | Covered (flow) / Partial | **M6** — real migration/import validation, legal/privacy notices and first-run state persistence belong to Phase 4C; prototype never auto-assigns sex |
| 15 | **Reminders, notifications, fasting/projections, advanced modules** | Not standalone in B+ | Only rest-timer alerts and related Settings switches appear | Not in prototype | **M4/M6** — retain module-gated production destinations (fasting, projections, running performance, recovery performance/metrics etc.) and map them into B+ surfaces; do not delete functionality during implementation |
| 16 | **Component system & overlays** — 50 production sheets, menus, dialogs, toasts, buttons, inputs, selects, date pickers, switches, empty/loading/error states | Extended `components`; shared `PF.Button/Field/Sheet/Menu/Dialog/Toast/Switch/Tabs/Seg/EmptyState/Skeleton` primitives | Every primitive rendered and interactive; focus trap, Escape/backdrop close, return focus, validation errors, loading states, destructive confirms, reduced motion, 320px fit | Covered (kit) | **M1** — port primitives into production CSS/JS modules without framework/runtime changes; map remaining production sheets (plate, lighten week, photo, licences, measurements, weigh-in, compare, all lifts, fasting detail, environment, etc.) to B+ patterns |

---

## 2. Consolidated destination gaps (explicit)

These production areas are **not** full standalone B+ prototype screens yet;
they must be preserved or deliberately redirected during Phase 4C:

1. **Progress leaf coverage:** `progress/strength_pr` is represented inside the
   PR table; `progress/strength-volume`, `strength-metric`, `exercise`, `muscle`,
   `muscle-load`, `set-effort` are represented by the combined Progress chart,
   records and muscle map; `recovery/performance`, `recovery-metrics`,
   `training-load`, `running`, `running-metric`, `run-performance`,
   `projections`, `bodyweight`, `measures`, `weekly/monthly/year-review` and
   `fasting` are not separate B+ leaves in this prototype.
2. **Reviews and reports:** weekly, monthly and yearly review flows and their
   share/export affordances are not yet represented as screens.
3. **Precise history detail:** strength detail illustrates the upper/lower
   session layouts; other strength/hybrid records need a generic record detail
   and edit/undo path.
4. **Sheets not rebuilt:** plate calculator, weigh-in/measurements, photo,
   licences, lighter week, compare, all lifts, fasting detail, environment,
   sleep/rating detail, routine folders/categories, past session, FIT time,
   program filters, storage diagnostics, some backup/history sheets.
5. **Real device integrations:** Health Connect reads, Garmin personal API key
   sealing, GPS/location, audio cues, notifications, Android hardware Back and
   local persistence are intentionally not simulated as done.
6. **Full catalogue content:** 5,718 exercises and 185 reviewed instruction
   sets are represented by 12 synthetic sample exercises in the prototype;
   production catalogue and media licensing remain unchanged.
7. **Advanced logging controls:** rest per side/partner rules are designed for
   supersets, but production-grade timers, plate math, tempo/drop-set modes,
   RPE/RIR analytics, autosave/resume, and post-save Undo are milestones.
8. **Settings directory depth:** the production 7-category directory and 12
   canonical leaves are consolidated into Settings/Profile/Connected/Backup;
   every leaf must remain reachable in implementation.
9. **Share export:** the share card preview is real DOM/CSS, but image
   generation, copy-to-clipboard and native sharing are prototype feedback
   states.
10. **Aliases / orphans:** 11 declared orphan destinations and 4 aliases in
    0.39.0 remain untouched; implementation must not accidentally resurrect
    retired destinations or route inconsistently.

---

## 3. Phase 4C implementation milestones (proposed order)

| Milestone | Outcome | Key exit checks |
|---|---|---|
| **M1 — Foundations & primitives** | Port tokens (Teal default / Blue option), system font stack, icons/brand mark, typography scale, card/button/field/sheet/menu/dialog/toast/switch primitives into production CSS/JS modules | Token contrast ≥4.5:1 both themes/accents; 44px targets; focus rings; reduced motion; no framework/bundler added |
| **M2 — Shell, Home, Train, Plans routing** | Adopt B+ shell and top-level screens behind existing destination registry; preserve tab/deep-link/back/module gates; wire Home state-aware empty/rest/deload/missed/returning handling to real data | Destination registry tests, route/tap-map parity, no orphan/alias regression, Android Back, offline precache |
| **M3 — Active logger & completion** | Rebuild logger DOM with B+ hierarchy around the existing set/session model; large inputs, ledger, rest bar, RIR/RPE/optional effort, warm-ups, supersets, unilateral, bodyweight, edit/skip, pause, focus mode, finish review | Existing data-safety & schema tests plus tap-map, touch-target, keyboard, timer/rest, undershoot tests; no calculation changes |
| **M4 — Progress & Plans consolidation** | Preserve every production analytics leaf/deep link, mapping each to B+ Progress regions or dedicated sub-screens; connect charts to existing calculations (no invented estimates); full calendar/program editor operations | Leaf-by-leaf parity checklist, deep-link tests, chart accessibility, 200% text, synthetic + real-calculation fixtures; no removed analytics |
| **M5 — Extended surfaces** | History/detail, live GPS run, exercise library/detail, recovery/check-in, connected apps, import/export | Activity detail for every type; real device integration boundaries; permission-denied paths; GPS foreground tests; catalogue/media licensing checks |
| **M6 — Settings, data safety, onboarding & share** | Complete settings directory; required explicit sex flow; real encrypted backup/restore/merge/export validation; share image export; legal/about screens | Migration/backup/restore round-trip tests, destructive confirm + Undo, privacy/publication checks, accessibility/localisation audit |
| **M7 — Full verification & release review** | `npm run verify`, `npm run browser:verify`, privacy/CI gates, visual evidence refresh, owner acceptance on physical device, release approval separately | All required checks green on exact head; no merge/deploy/release without owner approval |

---

## 4. Conclusion

The B+ prototype establishes a coherent, accessible design direction with a
demonstrated active-workout loop and broad screen coverage. It is **not** a
production port: the remaining work is primarily destination preservation,
real data/device integration, full settings/analytics leaf coverage, advanced
logger controls and data-safety validation — all captured above for
owner-approved Phase 4C planning. No production behaviour or data contract is
claimed as changed in Phase B.
