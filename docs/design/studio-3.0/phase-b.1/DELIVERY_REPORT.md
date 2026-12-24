# Studio 3.0 Phase B.1 — Delivery report

**Phase:** Studio 3.0 · Phase B.1 (refinement of accepted OpenHybrid
Performance **B+** direction)
**Status:** prototype + review evidence delivered for **owner approval**. Not
merged, not deployed, no production runtime, manifest, schema, storage, version
or signing changes.
**Base commit:** `2ec21376c4e55dc8bc4756ee48a6ed254dbc1d3f` (Phase B head, PR #29).
**Branch / PR:** `opencode/studio-3.0-phase-a` → draft PR
<https://github.com/openhybrid-app/OpenHybrid/pull/29>. The Phase B.1 head is the
single commit added on top of the base on that branch (see PR #29 head SHA after
push; this file is committed in that same commit, so it intentionally records
the base rather than a self-referential SHA).
**Date:** 2026-12-25.

---

## 1. What was asked and what was delivered

Phase B.1 refines the accepted consolidated **B+** design and adds the personal
and seasonal layer without reopening the direction or touching production:

- App-wide simplification: fewer container borders and nested boxes, shorter
  headings/labels, fewer repeated status echoes, compact mobile hierarchy.
- Mobile Home: greeting/date → compact readiness + interpretation → today /
  active-session recovery → visible Start/Resume → week calendar → coaching →
  detailed recovery → performance → recent activity, with Start/Resume above the
  fold at 360×800, 390×844, 412×915, 430×932 and prioritised at 320×568.
- Active logger refinements on short screens and keyboard-open layout, plus
  decimal weight, immediate Undo, edit set, repeat previous, RIR 0 / optional
  effort, independent unilateral sides, double-log guard, plate calculator,
  substitution, notes, pause/resume, leave draft and finish confirm.
- Progress hierarchy: compact heading, exact periods `7D / 30D / 3M / 1Y / All /
  Custom`, selectable headline metrics, immediate primary chart, plain-language
  interpretation, supporting metrics and drilldowns.
- Plans + full programme editor: compact programme identity, 8-week timeline
  without clipping (long programmes scroll with explicit controls), phases,
  schedule, routines, exercise order/sets/reps/RIR/RPE/rest/supersets/tempo/
  substitution, progression and deloads, duplicate routine, save/discard.
- New **Settings → Appearance & Personalisation** prototype with Appearance,
  Customise Home, App icon selection and Seasonal themes screens.
- 9-icon original set with adaptive safe-zone preview, masks and monochrome
  themed preview, independent of accent and season; Android production
  feasibility spec with no manifest change.
- Seasonal themes: Off by default, Automatic / Always on, Preview, accent
  override, intensity, animations, show during workouts, restore normal;
  Christmas flagship, Halloween, New Year, Easter, optional Birthday.
- Desktop/tablet preservation/refinement; selective two-column Home on larger
  screens, one-column stack on tablet and mobile where needed.
- Destination-level migration register generated from the real production
  registry; 23-vs-24 prototype inventory error resolved (Phase B was 23; Phase
  B.1 is 27 = 5 core + 22 extended).
- New Phase B.1 evidence directory with curated three-way comparisons,
  colour/icon/seasonal/logger/state galleries and owner index.

## 2. Preserved decisions and guardrails

- B+ Teal remains the default; Blue remains the alternative; dark/light retained,
  AMOLED added as a new appearance choice.
- Dark/light system-follow preference defaults to **Follow system** on new
  installs; existing stored appearance where present is respected.
- System sans typography, compact brand mark, desktop sidebar, four mobile
  destinations (Home, Train, Progress, Plans), A-style logger clarity, C-style
  tonal depth/personalisation, honest estimates and local-first/offline model
  retained.
- No production files were modified. Only `prototype/studio3/**`, new prototype
  scripts, and `docs/design/studio-3.0/phase-b.1/**` + documentation links are
  in Phase B.1. Phase A and Phase B evidence directories are untouched.
- No schema, storage migration, package version, Android manifest, signing,
  network, account, backend, sync or Phase 4C implementation.

## 3. Corrections made to the Phase B work

- Removed the duplicated “Recovery & readiness / Readiness” card nesting and
  repeated Check-in indicators on Home.
- Reordered mobile Home so Today’s action is above optional coaching/recovery/
  performance/recent cards; compact readiness shows only score/label plus a
  short interpretation and one-line why/recovery links on phones.
- Corrected old Progress default period from `4W` to `30D` and made the visible
  exact period labels `7D / 30D / 3M / 1Y / All / Custom` (4W/12W/6M remain
  internal/legacy only).
- Fixed duplicate `progress-metric` action registration and Home metric click now
  sets `30D`.
- Added the missing exercise-picker search input and effort-mode label refresh
  in the programme editor.
- Replaced muted grey action tokens in light mode with hue-preserving saturated
  accessible action colours (e.g. Teal light action now `#219c80` with dark ink
  instead of desaturated grey-green). All action backgrounds retain ≥3:1 against
  surfaces and ≥4.65:1 button-text contrast by derivation.
- Token derivation now guarantees `muted`, `faint` and `ink` readability against
  bg/panel/panel-2 even for tinted surfaces and extreme custom colours.
- Corrected the Phase B `PARITY_AUDIT.md` count (24) against the workbench list
  (23) in the new register without editing preserved Phase B evidence.

## 4. Screen and interaction summary

### Home
- Header: compact date/greeting only.
- Readiness compact by default on phones: score, status dot/label, plain
  interpretation; Auto = compact phones / expanded larger screens; expanded
  preference shows 4 supporting metrics.
- Today card keeps a single primary Start/Resume/View action with preview/menu
  secondary; active session takes precedence with Continue/Review + Discard
  draft. Low readiness offers a lighter session; no wearable and new athlete
  states are explicit and never fabricated; incomplete programme points to the
  editor.
- Week strip shows 7 days with state at a glance; coaching, recovery details,
  performance metrics (user choice up to 4) and recent activity remain optional
  and reorderable/hideable from Customise Home. Today and active recovery are
  protected and cannot be hidden.

### Active logger
- Sticky rest bar stays visible; active top bar hides duplicate status on short
  screens; Log set visible without scrolling at 320×568, 360×800 and 390×844.
- Keyboard-open mode at 390×500 hides exercise rail/ledger/notes/flags and keeps
  compact previous/suggested line, inputs, effort and Log set on-screen.
- Inputs accept decimals (0.5 kg step), RIR/RPE/optional effort incl. RIR 0;
  immediate Undo toast with pointer-enabled action; edit-set sheet; repeat
  previous; double-log guard on multi-click/detail>1; unilateral L/R sides record
  independently; warm-up/drop/AMRAP/assisted/timed/tempo representations;
  plate calculator; substitution; exercise/session notes; pause/resume; leave
  draft restores From Home; finish confirms early finish and post-save Undo
  restores review.
- Production requirements not implemented here (prototype memory only):
  durable autosave, crash/relaunch recovery, background rest notification and
  Android lifecycle integration.

### Progress
- Compact heading + History/Recovery entries; one 6-segment period control;
  selectable headline metric tiles; primary chart immediately below; plain
  interpretation; supporting metric cards, muscle map, records, endurance,
  pinned exercises, analytics tools (measurements, weekly review, projections,
  set effort) and recent sessions retained.

### Plans and Programme editor
- Programme identity card with edit/switch/menu; 8-week timeline fits at 390
  without clipped nodes; weeks/phases/deload markers and progression summary;
  week + month schedule views; selected-day actions; adherence/milestones.
- Editor supports phases add/remove/rename and week length, total duration,
  description, seven-day schedule, routine master/detail, add/reorder/remove
  exercises, sets/reps/effort mode + target/rest/superset/tempo/substitute,
  duplicate/new/remove routine, progression rule/load step/deload fields,
  explicit Save changes and confirmed discard of dirty edits. The prototype
  commits an in-memory copy to `PF.programs` and renders it on Plans; production
  persistence/versioning remains future work.

### Personalisation
See [PERSONALISATION_SPEC.md](PERSONALISATION_SPEC.md). Appearance modes:
Follow system, Light, Dark, AMOLED black; surfaces neutral/tinted; 12 named
accents + Custom colour picker/HEX/recent/apply/cancel/reset; live preview with
original chosen colour and derived tokens; Home customisation; app icon picker;
seasonal themes. Settings now exposes an Appearance & Personalisation row and
About reflects Phase B.1.

### Seasonal
See [SEASONAL_ARCHITECTURE.md](SEASONAL_ARCHITECTURE.md). Off by default;
Christmas/Halloween/New Year/Easter/optional Birthday; automatic windows local
time; accent override is temporary and never overwrites chosen appearance;
launcher icon never changes automatically; decorative layer is not injected in
Active/Run or focus mode by default; explicit show-during-workout opt-in;
reduced-motion safe; no seasonal assets loaded while off.

### Android icon picker
Nine original icons (Original, Studio, Midnight, Arctic, Signature Teal,
Performance Blue, Stealth, Christmas, Halloween) with SVG adaptive foreground/
background, safe-zone composition, four launcher mask previews and monochrome
preview. Confirm/cancel and restore Original. Selection is device-local; no
manifest or icon resources changed in production. See
[ANDROID_ICON_FEASIBILITY.md](ANDROID_ICON_FEASIBILITY.md).

## 5. Desktop and tablet

Approved desktop direction retained: sidebar + spacious content; Home uses two
columns from 980px container width (readiness/week/recent left, today/coaching/
recovery/performance right) with expanded readiness in Auto mode on larger
screens. Tablet 768 uses a compact single-column Home with visible weekly strip
status (no cramped mini-columns); appearance/icon/season screens use responsive
2/4-column grids. No horizontal page overflow verified at 768×1024, 1024×768,
1440×900 and 1920×1080 on key screens.

## 6. Destination migration register

Generated from `js/navigation/destinations.js` at the base commit by
`scripts/studio3p1-register.mjs`; see
[DESTINATION_REGISTER.md](DESTINATION_REGISTER.md) and JSON. Reconciled counts:

**129 total = 114 live (4 tabs, 5 faces, 55 screens, 50 sheets) + 11 orphan + 4
alias + 0 retired.**

All production destinations are retained; no capability removed. Four
already-declared orphans stay frozen; four aliases stay aliases. Proposed
additive production routes (not in the production registry or count):
`settings/appearance`, `settings/appearance/home`, `settings/appearance/icons`,
`settings/appearance/seasons` (+ optional custom-colour and icon-confirm
sheets). Prototype screen count: Phase B 23 (the 24 in the Phase B parity audit
was wrong), Phase B.1 27.

## 7. Evidence

Curated under `docs/design/studio-3.0/phase-b.1/`:

- Original exhaustive evidence (132 B.1 screenshots + 16 sheets; full Studio
  3.0 tree 1,042 files / 105.97 MiB) archived and verified outside Git, then
  removed from the merge tree. Retained curated gallery: 24 optimised images,
  8.02 MiB (within the 10 MiB budget). See EVIDENCE_REMEDIATION.md.
- Comparison sheets `0.39.0 → Phase B → Phase B.1` for Home, Active, Progress
  and Plans at 390×844 and 412×915, dark and light.
- All 27 screens overview, colour gallery (12 accents + custom extremes × light/
  dark/AMOLED), icon gallery (9 icons), seasonal before/after, logger 320 and
  keyboard/scenarios, Home states, desktop/tablet.
- Owner index: [GALLERY.md](GALLERY.md). Manifest:
  `evidence/manifest.json`.

## 7a. PR #29 closeout addendum

Owner-approved mandatory refinements, strengthened verification (667/667
assertions), expanded destination register, and evidence remediation are
recorded in [CLOSEOUT.md](CLOSEOUT.md) and
[EVIDENCE_REMEDIATION.md](EVIDENCE_REMEDIATION.md). The prototype changes
cover natural Home coaching language, Active all-exercises access and stripe
fix, Progress chart/label/truncation refinements, program terminology,
removal of colour-engine diagnostics, darker white-ink light Teal, refined
icons and stronger Festive seasonal treatment.

## 8. Verification and coverage (summary)

Full evidence and risk matrix: [VERIFICATION.md](VERIFICATION.md).
- `node scripts/studio3p1-verify.mjs`: **580 / 580 assertions passed**.
- `node scripts/studio3-verify.mjs` (Phase A preserved): **98 / 98 passed**.
- `npm run verify`: **passed** (privacy check, typecheck, version, build id,
  precache, workflow, theme guard, 4574/4574 Node tests, smoke).
- `node scripts/studio3p1-capture.mjs`: 132 PNG + 16 sheets, 0 capture errors.

The B.1 suite covers all 27 screens, 11 athlete states, 16 logger scenarios,
both B+ accents, light/dark/AMOLED, extreme custom colours, source-token and
rendered-DOM contrast, 200% root text scaling on key screens, Home Start/Resume
visibility at five phone viewports, seasonal boundaries/rollover/Easter/reduced
motion, Home reorder/hide persistence in-session, icon confirm/cancel/persistence,
and plans/editor timeline/routine editing. Real-device Android behaviour is
**not** verified; see [PHYSICAL_ACCEPTANCE.md](PHYSICAL_ACCEPTANCE.md). Public
CI on PR #29 remains the exact-head repo gate (static/browser/Android/security)
and is recorded on the PR after push.

## 9. Defects, limits and honest critique

- **This is still a prototype**, not production implementation. Preferences and
  edits live in the in-memory workbench session; there is no schema migration,
  backup/restore or durable autosave. The active logger’s real-device keyboard,
  IME decimal entry, native Back gesture, lifecycle interruption and background
  rest alerts need Android implementation and physical testing.
- **App-wide simplification is partial, not a blanket 25%/30% number.** Measured
  390 dark DOM/text changes vs Phase B: Home words −27% (271→197), Plans −22%
  (133→104), Active −9% (74→67), Progress **+64%** (157→258) because B.1 adds
  explicit period/metric labels, interpretation and supporting-metric context
  that the simpler Phase B screen omitted. Borders counted in rendered DOM fell
  37% Home (30→19), 30% Progress (44→31), 32% Plans (38→26), 10% Active (60→54)
  because the logger keeps necessary field boundaries. Cards reduced from 6→5
  on Home and 5→4 on Plans, but not 25% fewer cards overall. This is the honest
  trade-off: clarity and required information were prioritised over hitting a
  copy target on every screen.
- **Seasonal presentation is deliberately restrained**; in the current
  prototype the tasteful brand/corner/snow layer is subtle and the flagship
  Christmas head illustration is clearest in the preview/empty states rather
  than dominating Home. Owner may want a more visible flagship flourish.
- **Light-mode action ink is dark on saturated colours** (e.g. Teal `#219c80`
  with dark ink) to reach contrast; it is accessible and hue-preserving but the
  owner may prefer white ink with a darker teal action instead. This is a design
  choice to review in the screenshots.
- **Progress “pinned exercises” text truncates** with ellipsis on narrow screens
  by design; full labels/details open via the exercise drilldown. Custom range
  uses synthetic preview values; production analytics calculations are not
  changed or tested here.
- **Tablet Home remains one column** at 768; a two-column tablet layout was
  evaluated and rejected for cramped 54px week tiles/readability, not shipped.
- **200% text coverage** was verified on six key screens at 390, not every one
  of 27 screens; all 27 were verified at default text size at 390. Full WCAG /
  TalkBack / Switch Access audit and landscape/split-screen tests were not run.
- **Rendered contrast check** computes fg/bg from rendered CSS on the Appearance
  screen across nine extreme custom colours × three modes × two surfaces (3:1
  threshold for any visible text; source token pairs checked at 4.5:1). It is not
  a pixel-sampled contrast audit of every screen state, and gradients/disabled
  text are excluded.
- **Icon selection** was verified only in the web prototype; no Android
  launcher, shortcut, notification, GPS foreground service or upgrade path was
  touched or physically tested. Launcher behaviour is a real risk documented in
  the feasibility spec.
- **Database/storage**: no schema changes; production needs additive validated
  prefs with backup/restore/defaults and round-trip tests before shipping.
- **Performance**: SVG seasonal layer and gradients are small, but animation
  cost on low-end Android and launcher refresh cost are unmeasured.

## 10. Owner decisions required

1. Approve or redirect the overall **B+ refinement** and Home/Progress/Plans/
   Active hierarchy shown in the comparison sheets.
2. Approve **Settings → Appearance & Personalisation** as a new Settings entry
   and the four proposed additive destination IDs (or choose to fold Seasonal/
   Icons into existing settings pages).
3. Confirm appearance options: AMOLED black, neutral/tinted surface style,
   12 named accents and custom colour policy; review light-mode action ink
   choice (dark-on-saturated vs darker action + white ink).
4. Confirm the **9 icon set**, naming, and whether all nine ship initially;
   approve the Android activity-alias approach (or restrict to fewer icons).
5. Confirm seasonal themes, Christmas flagship level, default off, no automatic
   launcher change, and whether Birthday should require stored DOB opt-in.
6. Approve production implementation scope and sequence (see
   [ROADMAP.md](ROADMAP.md)); decide whether appearance/seasonal/icon work comes
   before or as part of M4–M6.
7. Approve moving from prototype to production implementation, including the
   additive schema/preferences migration, active-session autosave/recovery
   requirements, and physical-device acceptance plan.

**Stopping here for owner approval as required. No merge, deploy, tag, release,
store publication, signing change or Phase 4C work.**
