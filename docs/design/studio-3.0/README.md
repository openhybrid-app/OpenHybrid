# Studio 3.0 — Phase A exploration, Phase B consolidated B+, Phase B.1 refinement and Phase 4C production

**Status:** Phase A delivered; Phase B consolidated OpenHybrid Performance (B+)
prototype/evidence preserved; Phase B.1 refinement, personalisation, app icon
picker, seasonal themes and curated evidence preserved. **Phase 4C production
implementation M1–M6 shipped as OpenHybrid 0.40.0 — Studio 3.0** through PR #32
(squash merge `50ac3672`, annotated tag `v0.40.0`, deployed to production web,
published as a GitHub pre-release; [phase-4c/PRODUCTION_REPORT.md](phase-4c/PRODUCTION_REPORT.md)).
Schema remains **v23**; the 0.39.0 release and all earlier assets remain
preserved. Physical Pixel 8 Pro acceptance and live Garmin/Health Connect
validation remain separate post-release manual gates and are not represented as
completed.

## Phase B.1 — refinement + personalisation (current review package)

1. **[phase-b.1/DELIVERY_REPORT.md](phase-b.1/DELIVERY_REPORT.md)** — what
   changed in Home/Active/Progress/Plans/editor, personalisation, icon picker,
   seasonal themes, verification summary, defects/limits, critique and owner
   decisions.
2. **[phase-b.1/GALLERY.md](phase-b.1/GALLERY.md)** — owner-friendly visual
   index: 0.39.0 → Phase B → Phase B.1 comparisons, 27-screen overview, accent
   and extreme custom colour galleries, 9-icon gallery, seasonal before/after,
   logger 320/keyboard, Home states and desktop/tablet.
3. **[phase-b.1/DESIGN_SPEC.md](phase-b.1/DESIGN_SPEC.md)**,
   **[PERSONALISATION_SPEC.md](phase-b.1/PERSONALISATION_SPEC.md)**,
   **[SEASONAL_ARCHITECTURE.md](phase-b.1/SEASONAL_ARCHITECTURE.md)** — B.1
   design, preferences/token derivation, custom colour, Home customisation and
   seasonal architecture.
4. **[phase-b.1/ANDROID_ICON_FEASIBILITY.md](phase-b.1/ANDROID_ICON_FEASIBILITY.md)**
   — production feasibility only (activity aliases, component switching,
   fallback, shortcuts, upgrades, deep links, notifications, GPS/workout
   interruption); **no production manifest changes**.
5. **[phase-b.1/DESTINATION_REGISTER.md](phase-b.1/DESTINATION_REGISTER.md)** —
   every production destination mapped. Phase B.1 closeout reconciled **129
   total = 114 live (4 tabs, 5 faces, 55 screens, 50 sheets) + 11 orphan + 4
   alias**; the Phase 4C production branch adds four M6 Appearance destinations
   and the regenerated register now covers **133 = 118 live (4/5/59/50) + 11
   orphan + 4 alias** with M1–M6 implementation statuses. Phase B was 23 screens
   (the 24 in the Phase B parity audit was an error); B.1 is 27 (5 core + 22
   extended).
6. **[phase-b.1/VERIFICATION.md](phase-b.1/VERIFICATION.md)**,
   **[PHYSICAL_ACCEPTANCE.md](phase-b.1/PHYSICAL_ACCEPTANCE.md)**,
   **[ROADMAP.md](phase-b.1/ROADMAP.md)** — exact coverage/risk matrix, physical
   Android checklist for Pixel 8 Pro/others, updated M1–M7 roadmap.
7. **Phase B.1 evidence (curated):** `gallery/phase-b.1/` (16 optimised review
   sheets; full curated gallery 24 images ≈ 8.02 MiB) and
   `phase-b.1/evidence/manifest.json`. Exhaustive original captures (including
   132 B.1 PNGs + 16 sheets and the Phase A/B sets) were archived outside Git
   and verified before removal; see
   [phase-b.1/EVIDENCE_REMEDIATION.md](phase-b.1/EVIDENCE_REMEDIATION.md).
8. **Reproduce:** `node scripts/studio3p1-capture.mjs`,
   `node scripts/studio3p1-verify.mjs`, `node scripts/studio3p1-register.mjs`,
   `node scripts/studio3-evidence-check.mjs`.
   Prototype: `node prototype/studio3/serve.mjs` and select B+ Teal/Blue; new
   screens are under **More screens**, and URL params include `appearance`,
   `accent`, `custom`, `surface`, `season`, `seasonMode`, `seasonOverride`,
   `seasonIntensity`, `icon`, `keyboard`, `today`.

## Phase B — OpenHybrid Performance (B+) preserved quick links

1. **[phase-b/DELIVERY_REPORT.md](phase-b/DELIVERY_REPORT.md)** — consolidated
   decisions, strongest elements from A/B/C, Teal vs Blue recommendation,
   milestones, verification and remaining owner design concerns.
2. **[phase-b/GALLERY.md](phase-b/GALLERY.md)** — rendered 9-viewport
   comparisons, separate high-resolution mobile sheets per major screen,
   extended-screen sheets, state sheets and direct screenshot links.
3. **[phase-b/PARITY_AUDIT.md](phase-b/PARITY_AUDIT.md)** — 0.39.0 destination
   traceability, explicit gaps and proposed Phase 4C milestones.
4. **Prototype:** run `node prototype/studio3/serve.mjs` and open
   <http://127.0.0.1:8080/prototype/studio3/>. Select **OpenHybrid
   Performance — Teal** or **Blue**, then use **More screens** and
   **Performance states** in the workbench.
5. **Phase B evidence:** curated review sheets in `gallery/phase-b/`; the
   exhaustive 520 PNG + 44 sheet set is preserved in the external archive and
   reproducible locally with the capture scripts. Verification log retained at
   `phase-b/evidence/studio3p-verify.txt`.
6. **Reproduce / prepare:** `node scripts/studio3-evidence-prepare.mjs`
   regenerates exhaustive captures (gitignored) and the curated gallery;
   `node scripts/studio3p-verify.mjs` preserves the Phase B suite.

## Phase A archive (preserved)

## Read / review in this order

1. **[DELIVERY_REPORT.md](DELIVERY_REPORT.md)** — the full Phase A report:
   0.39.0 critique, research, three directions, preview launch, gallery,
   strengths/weaknesses, recommendation, implementation roadmap, technical
   debt and production-unchanged confirmation.
2. **[Local interactive preview](../../../prototype/studio3/README.md)** — run
   `node prototype/studio3/serve.mjs` and open
   <http://127.0.0.1:8080/prototype/studio3/>.
3. **[RESEARCH.md](RESEARCH.md)** — public references, observations and how
   they informed the directions.
4. **[CONCEPTS.md](CONCEPTS.md)** — design-system fundamentals (palette,
   type, spacing, surfaces, buttons, navigation, icons, charts, inputs,
   cards/lists, motion, dark/light, measured contrast) per direction.
5. **[GALLERY.md](GALLERY.md)** — curated committed visual review gallery and
   index to the archive/remediation record for the exhaustive Phase A captures
   (70 baseline, 150 concept, contact sheets, workbench).
6. **Exhaustive captures** are excluded from Git and reproducible locally via
   `node scripts/studio3-evidence-prepare.mjs` (or `studio3-capture.mjs` for
   Phase A baseline evidence); `studio3-verify.mjs` regenerates missing Phase A
   evidence automatically from a clean checkout.
7. **Verification** — [`evidence/studio3-verify.txt`](evidence/studio3-verify.txt)
   records the passing 98-check run (667/667 for Phase B.1 closeout in
   `phase-b.1/VERIFICATION.md`).

## Evidence summary

- **Baseline:** 70 / 70 captures, 0 page errors, 0 document overflow.
- **After:** 150 / 150 captures, 0 page errors, 0 surface/document overflow.
- **Contact sheets:** 14 viewport/theme sheets + 4 all-screens sheets (JPG,
  full page; HTML versions live beside them).
- **Automated verification:** 98 checks passed — workbench controls, baseline
  loading, all prototype interactions, 210 viewport/theme/screen layout audits
  (44px targets, accessible names, single visible `h1`, keyboard focus rings,
  no external requests), 15 screens at 200% root text (no horizontal overflow
  or clipped content), AA contrast on key design tokens for all six
  concept/theme combinations, and evidence completeness.

## Decision required

Owner visual selection of one direction (recommended: **Concept C — Premium
Hybrid**, with active-logging density from A and explicit empty-state/filter
discipline from B) before any application-wide redesign begins.
