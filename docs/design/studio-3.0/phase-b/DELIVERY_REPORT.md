# Studio 3.0 Phase B — consolidated design delivery report

**Status:** Phase B consolidated prototype and visual evidence delivered for
independent owner review. **Stop point:** no production implementation, merge,
deployment, tag, release, self-hosting or Phase 4C work has been performed.
Production 0.39.0 runtime, schemas, calculations and Phase A evidence remain
unchanged.

**Design direction:** **OpenHybrid Performance (B+)** — 75% Concept B
(foundation), 15% Concept A (logging simplicity) and 10% Concept C
(personalisation, readiness craft and tonal depth).

**Prototype:** `prototype/studio3/` workbench with **B+ Teal** (preferred) and
**B+ Blue**, each dark and light, across **23 screens** (5 core + 18 extended),
10 active-workout scenarios, 6 Home athlete states and honest empty states.

**Draft PR:** <https://github.com/openhybrid-app/OpenHybrid/pull/29> (continue
on existing draft; do not merge). Exact delivered commit SHA is reported in the
hand-off message and PR description.

---

## 1. Consolidated decisions

1. **One layout, two accents.** The B+ Teal and B+ Blue concepts share identical
   layouts, component structure, typography, content and interactions; only the
   accent and supporting neutral tokens change through `data-accent`.
2. **Studio typography without editorial excess.** System sans stack only
   (no bundled fonts, no serif display, no gold/brass primary, no oversized
   editorial headlines, no all-caps-heavy or monospace labels). Size/weight
   hierarchy does the work; labels stay readable at 390px and 200% text.
3. **Flat, calm surfaces.** Warm-paper light and deep charcoal/navy dark
   surfaces; 16px content cards with subtle tonal differentiation, 10px controls,
   no glow/glass/gradients as decoration. Teal primary action carries the
   single strongest emphasis per screen.
4. **Colour has a job and never acts alone.** Strength (violet), running
   (sky/blue), conditioning (amber), recovery/mobility (green/pink), done,
   warning, record and destructive tones are paired with icons and text labels.
5. **Readiness leads to a decision.** The Home readiness hero answers “can I
   train hard today?” with a score, labelled drivers, trend and a specific
   recommendation; verified-readiness empty states never fabricate a score.
6. **Active workout is the highest-priority screen.** Large weight/reps inputs,
   RIR/RPE/optional-effort control, full-width log action, flat set ledger,
   sticky rest timer, warm-ups, supersets, unilateral (left/right), bodyweight,
   edit/skip, pause, completed state, focus mode and clear exit/finish paths.
7. **Charts are labelled, inspectable and honest.** Every estimate carries an
   explanation; charts are keyboard-inspectable (arrow keys + live readout);
   conditioning/empty periods are explicitly “no sessions logged”, not zero.
8. **Brand mark + wordmark.** Retained existing wordmark language with a compact
   two-bar/diagonal local SVG mark derived from the favicon geometry; no remote
   or competitor assets.
9. **Local-first prototype memory only.** Prototype state is in
   `window.__PF_SESSION`; production data, storage, backup and schema are not
   touched.
10. **Phase A preserved.** A, B and C concepts and all Phase A captures,
    manifests, reports and gallery remain intact in the workbench and docs.

---

## 2. Strongest elements taken from each concept

### From Concept B — Performance Dashboard (75% foundation)
- Athlete control-room composition: readiness hero, Today session, week state,
  performance tiles, coaching and recent records in a desktop grid.
- Icon sidebar (expanded/collapsed on desktop, icon rail on tablet), dense
  analytics with tiles + inspectable chart + records/muscle/endurance panels.
- Colour-coded disciplines with explicit labels and a dark-first technical feel.

### From Concept A — Athletic Minimal (15%)
- Logger clarity: dominant weight/reps inputs, single full-width log button,
  flat ledger instead of nested cards, sticky rest bar, quiet typography.
- Generous touch targets and direct hierarchy, especially at 320px.
- Honest, plain-language empty states and explicit “not estimated” copy.

### From Concept C — Premium Hybrid (10%)
- Personal greeting and warmth on Home; readiness interpreted in a coaching
  voice rather than only a number.
- Tonal surface depth, rounded focus-mode logger and considered onboarding /
  profile setup that feels calm and personal without serif or brass styling.

---

## 3. Teal vs Blue recommendation

**Recommendation: ship B+ Teal as the default.** Both accents are visually
complete and pass the same contrast, target, focus and responsive checks.

| Consideration | B+ Teal | B+ Blue |
|---|---|---|
| Continuity with 0.39.0 brand | Strong (teal lineage, freshly deepened) | New accent language |
| Warm-paper light / charcoal dark identity | Distinctive, calm, human | Cooler, more clinical |
| Active logger hierarchy | Clear primary action; accent feels active | Equally clear; slightly more technical |
| Fitness-category distinctiveness | More ownable for OpenHybrid | Closer to generic performance dashboards |
| Theme parity | Full dark/light support | Full dark/light support |

**Blue** is valuable as an alternate accent (or athlete-selectable option
later), but the strongest brand + product fit is **Teal**, with Blue's token
structure kept as the swapping proof.

---

## 4. Screen + state coverage

**Core screens (5):**
1. **Home** — greeting, state chip, readiness, Today, week strip/legend,
   coaching, performance, recent activity & records.
2. **Train** — Today card, quick start, saved routines + favourites, live
   routine preview, recent workouts, favourite exercises, library entry.
3. **Active workout** — focus-ready logger with all scenarios below.
4. **Progress** — period rail, metric tabs, KPI tiles, inspectable chart,
   muscle focus/body map, PR table, endurance, conditioning empty state and
   custom range sheet.
5. **Plans** — programme head, progression timeline with custom/deload phases,
   week/month calendar, selected-day detail, adherence, milestones, programme
   menu/discovery and editor entry.

**Extended screens (18):** Activity History, Strength detail, Running detail,
Exercise Library, Exercise detail, Workout completion & review, Active GPS run,
Share Studio, Program editor, Recovery dashboard, Recovery metric detail, Daily
check-in, Settings, Profile editor, Connected apps, Backup & restore, Onboarding
& restore entry, Component kit.

**Verified states/scenarios:**
- Home athlete states: populated, empty, rest day, deload week, missed session,
  returning after a break.
- Active scenarios: normal, long (8 exercises), superset + partner rest,
  unilateral left/right, bodyweight + warm-up, RPE/optional effort, paused,
  completed, edited + skipped set, focus mode.
- Honest empty states: Home, Progress, History, Recovery, Recovery metric,
  Plans; plus no-device/no-measurement states on recovery surfaces.
- Device-independent shell: mobile dock, tablet icon rail, desktop expanded /
  collapsed sidebar, focus-mode chrome, sheets, menus, dialogs, toasts.

---

## 5. Visual evidence

**Location:** [`phase-b/GALLERY.md`](GALLERY.md) · curated sheets in
[`../gallery/phase-b/`](../gallery/phase-b/compare-dark-390x844.jpg) · verification
log [`evidence/studio3p-verify.txt`](evidence/studio3p-verify.txt). The exhaustive
520 screenshot + 44 sheet set and original manifest were preserved in the
verified external archive during PR #29 closeout and removed from Git; see
[`../phase-b.1/EVIDENCE_REMEDIATION.md`](../phase-b.1/EVIDENCE_REMEDIATION.md).

- **520 screenshots** with **0 capture failures**:
  - 0.39.0 baseline at the two new viewports (320×568, 430×932; existing 7
    viewports reused from preserved Phase A evidence) and 2× mobile captures.
  - Concept B at all 9 viewports × 2 themes × 5 core screens + 2× mobile.
  - B+ Teal and B+ Blue each: 9 viewports × 2 themes × 5 core screens;
    2× mobile; 18 extended screens × 2 themes at 390×844; 18 extended at
    1440×900; 40 state/scenario captures.
  - 2 workbench captures with B+ controls visible.
- **44 contact sheets** (JPG + HTML beside them): 18 viewport/theme comparisons
  (baseline → B → Teal → Blue), **10 per-screen high-resolution mobile sheets**
  (five core screens × dark/light, 2× captures at 390 CSS px), 6 extended-sheet
  overviews, 10 state sheets (Home, Active scenarios, Empty states).
- **Viewports covered:** 320×568, 360×800, 390×844, 412×915, 430×932, 768×1024,
  1024×768, 1440×900, 1920×1080.
- **Inspected visually:** comparison sheets, high-res mobile sheets (including
  Home, Active, Progress, Plans and extended screens), active scenarios and
  Home/empty states. Screenshots were rendered from the live prototype, not
  composed mockups.

---

## 6. Functional parity summary

Full matrix, explicit gaps and milestones: [`PARITY_AUDIT.md`](PARITY_AUDIT.md).

- Production 0.39.0 declares **129 destinations** (114 live: 4 tabs, 5 faces,
  55 screens, 50 sheets; plus 11 orphans and 4 aliases).
- B+ consolidates these into a coherent 23-screen prototype while preserving
  the product jobs of Home, Train, Active, Progress, Plans, History, Library,
  Recovery, Check-in, Settings, Profile, Connected apps, Backup & restore,
  Onboarding, completion/review, sharing and running.
- **Main parity gaps to resolve before/within Phase 4C:** all individual
  Progress leaves/deep links (reviews, projections, fasting, bodyweight,
  measures, recovery performance/metrics, running metrics), full Settings
  category tree, full 5,718 exercise catalogue/media, real device/data
  integrations, advanced logger controls (plates, drop sets/AMRAP, tempo,
  autosave/resume, undo), generic history record detail/edit, some production
  sheets, and real backup encryption/restore validation/share export.

### Implementation milestones (owner approval required before starting)

1. **M1** Design tokens/primitives & icon/brand system in production modules.
2. **M2** Shell, navigation, Home, Train, Plans behind existing destinations
   and module gates.
3. **M3** Active logger + completion/review integrated with existing session
   model and data-safety tests.
4. **M4** Progress/Plans leaf preservation + real calculations and deep links.
5. **M5** Extended surfaces + real device/integration boundaries.
6. **M6** Full Settings/Profile/Connected/Backup/Onboarding/Share + data-safety
   and accessibility gates.
7. **M7** Full verification, owner/device acceptance, release process
   (separately approved).

---

## 7. Verification & accessibility

**Commands and results on the delivered worktree:**
- `node scripts/studio3p-capture.mjs` — regenerated Phase B evidence (0 failures,
  0 baseline warnings).
- `node scripts/studio3p-verify.mjs` — **715 assertions passed, 0 failures**
  (saved in `phase-b/evidence/studio3p-verify.txt`).
- `node scripts/studio3-verify.mjs` — **98 Phase A checks passed** (existing
  workbench and A/B/C evidence unchanged).
- `npm run verify` — **passed** (privacy audit, typecheck, version, build-id,
  precache, workflow, theme guard, 4,574 unit tests and smoke). Production
  runtime and assets were not modified; CI browser shards run on the exact PR
  head, and `npm run browser:verify` was not rerun locally for this
  prototype/docs-only change.

**Phase B verification coverage:**
- Workbench integration: Teal/Blue selection, extra screen selector (B+ only),
  athlete state selector, session scenario selector, deep-link parsing,
  Phase A preservation, no page errors.
- Interaction flows: 100+ scripted interaction assertions across every core/extended screen,
  active scenarios, sheets/dialogs/menus/toasts, onboarding explicit-sex
  validation, check-in validation, backup/restore/export dialogs, running
  pause/lap/finish, program editor, share studio and state switching.
- Layout/targets/names: core screens at all 9 viewports × 2 themes × 2 accents
  (180 loads); extended screens at 390×844 both themes both accents (72 loads)
  and 768×1024 / 1440×900 dark both accents (72 loads); active scenarios at
  390×844 (20 loads) and narrow 320×568 (6 loads). Checks: no horizontal
  overflow, no page errors, exactly one visible `h1`, every visible control
  ≥44×44px (checkbox inside ≥44px label accepted), accessible names, no
  external requests.
- 200% root text at 390×844 across all 23 screens × both accents: no horizontal
  overflow, no clipped labels, no elements beyond viewport (excluding
  intentional horizontal-scroll regions).
- Colour contrast: WCAG 2.2 AA ≥4.5:1 on key text/background tokens for all
  four accent/theme combinations (ink, muted, faint, action, accent, done,
  warning, record, danger).
- Keyboard/focus/overlays: visible Tab focus ring, chart arrow-key inspection
  + live readout, dialog/alertdialog semantics, sheet focus trap, Escape close,
  focus return to trigger, reduced-motion transition collapse, 320px overlay
  fit, `aria-current` on mobile dock.
- Evidence completeness: all 520 screenshots exist with no recorded page
  errors/overflow; 44 sheets present with readable data; required state
  captures present; Phase A manifests and evidence preserved (70 baseline +
  150 after).

Final run output is saved in
[`evidence/studio3p-verify.txt`](evidence/studio3p-verify.txt) after the last
passing verification run.

---

## 8. Remaining design concerns for owner review

1. **Teal vs Blue final choice** — recommendation is Teal; confirm whether Blue
   ships as an alternate accent or is archived.
2. **Density vs calm on 320–390px** — Active and Train intentionally trade
   dashboard density for a single primary action; owner should confirm the
   amount of scrolling on Home (especially mobile) is acceptable.
3. **Tablet Home layout** — at 768×1024 Home stacks into one column to preserve
   44px week tiles; if a two-column tablet composition is preferred, the week
   strip needs a different layout (e.g. horizontal week picker).
4. **Progress consolidation** — the B+ information architecture groups many
   production leaves. Confirm the grouping (and which leaves need dedicated
   sub-screens/deep links preserved) before M4.
5. **Program editor depth** — prototype supports phases, durations, schedule
   template, routine ordering and creation stub; exercise-level program editing
   remains a design/implementation decision.
6. **Active logger edge cases** — plate math, drop sets/AMRAP, tempo/time-based
   sets, per-side rest rules and autosave/resume need owner confirmation on
   priority; prototype demonstrates core loop + major variants.
7. **Share Studio fixed-format card typography** — card preview uses fixed
   canvas-relative sizing for export predictability; accessibility scaling is
   intentionally applied to app UI, not the exported image canvas.
8. **Real integrations** — Health Connect, Garmin, GPS, Android Back, notch/safe
   area and haptics require physical-device acceptance beyond prototypes.
9. **Data safety implementation** — encrypted backup/restore merge/replace,
   Undo and migration validation are simulated here; Phase 4C must preserve
   existing schema/backup contracts with full round-trip tests.
10. **Token drift** — Blue/Teal currently live in prototype CSS; production
    implementation should map them to the Studio token files with contrast
    tests in CI.

---

## 9. Final review checklist & 10-point hand-off

- [x] Consolidated B+ Teal and B+ Blue prototype in the existing workbench.
- [x] Core + extended screens, states, active scenarios, responsive shells.
- [x] Visual evidence (520 screenshots; 44 sheets; 9 viewports; dark/light).
- [x] Functional parity audit, gaps and implementation milestones documented.
- [x] Prototype accessible/responsive checks + evidence completeness verified.
- [x] Phase A evidence preserved; production 0.39.0 untouched.
- [ ] Owner approval of direction (Teal/Blue, density, parity grouping).
- [ ] Separate approval to begin Phase 4C production implementation.

**Final report items:**
1. **Consolidated decisions:** B+ with 75% B foundation, A logger clarity, C
   personal/tonal craft; identical Teal/Blue layouts; calm flat Studio system;
   system sans, no serif/gold/caps-heavy styling; local-first memory.
2. **Strongest elements:** B control-room structure + analytics; A dominant
   logging hierarchy/flat ledger; C warm readiness interpretation, focus mode
   and onboarding composure.
3. **Teal vs Blue:** ship **Teal** as default; keep **Blue** as validated
   alternate accent.
4. **PR:** <https://github.com/openhybrid-app/OpenHybrid/pull/29> — exact head
   SHA in hand-off message/PR description.
5. **Gallery links:** [`GALLERY.md`](GALLERY.md) plus GitHub links in PR
   description; contact sheets under `docs/design/studio-3.0/phase-b/contact-sheets/`.
6. **Mobile screenshot links:** 10 per-screen high-resolution sheets
   (`mobile-<screen>-<theme>.jpg`), plus individual `screenshots/<accent>/<theme>/`.
7. **Parity audit/gaps:** [`PARITY_AUDIT.md`](PARITY_AUDIT.md) — 129 registry
   destinations, gaps listed by area, no production change.
8. **Verification/accessibility:** listed in §7 and evidence log; run final
   `studio3p-verify`, `npm run verify` and browser checks before push.
9. **Implementation milestones:** M1 primitives → M2 shell/Home/Train/Plans →
   M3 logger/completion → M4 Progress/Plans consolidation → M5 extended →
   M6 data/settings/share → M7 verification/release approval.
10. **Remaining design concerns:** Teal/Blue choice, mobile density, tablet
    Home stack, Progress leaf consolidation, program editor depth, logger edge
    cases, real device integrations, backup validation and token mapping.
