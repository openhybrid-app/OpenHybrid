# Studio 3.0 — Phase A design exploration

**Status:** delivered for owner visual selection. No Phase 4C implementation,
merge, deployment, tag or release has been performed. Production remains
OpenHybrid **0.39.0**.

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
