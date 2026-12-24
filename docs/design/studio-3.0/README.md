# Studio 3.0 — Phase A exploration, Phase B consolidated B+, Phase B.1 refinement

**Status:** Phase A delivered; Phase B consolidated OpenHybrid Performance (B+)
prototype/evidence preserved; **Phase B.1 refinement, personalisation, app icon
picker, seasonal themes and curated evidence delivered for owner approval**. No
production runtime, schema, manifest, merge, deployment, tag, release or Phase
4C work has been performed. Production remains OpenHybrid **0.39.0**.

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
   every production destination mapped; reconciled **129 total = 114 live
   (4 tabs, 5 faces, 55 screens, 50 sheets) + 11 orphan + 4 alias**; Phase B
   was 23 screens (the 24 in the Phase B parity audit was an error); B.1 is
   27 (5 core + 22 extended).
6. **[phase-b.1/VERIFICATION.md](phase-b.1/VERIFICATION.md)**,
   **[PHYSICAL_ACCEPTANCE.md](phase-b.1/PHYSICAL_ACCEPTANCE.md)**,
   **[ROADMAP.md](phase-b.1/ROADMAP.md)** — exact coverage/risk matrix, physical
   Android checklist for Pixel 8 Pro/others, updated M1–M7 roadmap.
7. **Phase B.1 evidence (curated):** `phase-b.1/screenshots/` (132 PNGs),
   `phase-b.1/sheets/` (16 sheets), `phase-b.1/evidence/manifest.json`; ≈16.47 MB.
   Baseline and Phase B evidence below are preserved and not modified.
8. **Reproduce:** `node scripts/studio3p1-capture.mjs`,
   `node scripts/studio3p1-verify.mjs`, `node scripts/studio3p1-register.mjs`.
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
5. **Phase B evidence:** `phase-b/screenshots/` (520 PNGs),
   `phase-b/contact-sheets/` (44 sheets), `phase-b/evidence/manifest.json` and
   `phase-b/evidence/studio3p-verify.txt`.
6. **Reproduce:** `node scripts/studio3p-capture.mjs` and
   `node scripts/studio3p-verify.mjs`.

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
5. **[GALLERY.md](GALLERY.md)** — complete indexed visual comparison gallery:
   all 18 contact sheets (rendered inline and linked), the 70 baseline
   captures, all 150 concept captures and the 3 workbench captures.
   Contact-sheet metadata: [`contact-sheets/manifest.json`](contact-sheets/manifest.json).
6. **Screenshots**
   - `screenshots/baseline/<theme>/<screen>-<vp>.png` — 70 captures of the
     released 0.39.0 runtime with the deterministic synthetic athlete.
   - `screenshots/after/<concept>/<theme>/<screen>-<vp>.png` — 150 captures of
     the final prototypes (all seven viewports for Home/Active/Progress in both
     themes; Train/Plans at 390×844 and 1440×900 in both themes).
   - `screenshots/workbench/` — preview workbench screens.
7. **Verification** — [`evidence/studio3-verify.txt`](evidence/studio3-verify.txt)
   records the passing 98-check run.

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
