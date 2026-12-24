# Studio 3.0 Phase B.1 — Evidence gallery and review index

Owner-friendly visual index for the Phase B.1 refinement, personalisation,
launcher-icon and seasonal review. All images are generated locally from
synthetic prototype data and original local assets; no network assets or real
athlete data. Baseline 0.39.0 and Phase B evidence are historical reference
captures used in the comparison sheets.

## Evidence remediation summary (PR #29 closeout)

- **Original exhaustive evidence archived outside Git:** 1,042 files
  (953 images, including 132 Phase B.1 screenshots + 16 sheets), **105.97 MiB**
  total Studio 3.0 tree at archive time (commit `ebc2a74c`), with per-file
  SHA-256 checksums, archive manifest, compressed tarball and a verified
  extraction/restore test. Archive location (local, outside repository):
  `~/Library/Application Support/OpenHybrid/studio3-evidence-archive/phase-b1-ebc2a74c-2026-12-25/`.
  See [EVIDENCE_REMEDIATION.md](EVIDENCE_REMEDIATION.md).
- **Committed visual evidence:** curated optimised gallery **24 images,
  8.02 MiB**, under `docs/design/studio-3.0/gallery/` (within the 10 MiB
  combined Studio 3.0 budget).
- **Generated exhaustive capture paths** are excluded from Git via `.gitignore`
  while capture scripts remain reproducible.

## Start here (curated review gallery)

| What to review | Open |
|---|---|
| Three-way Home comparison (0.39.0 → Phase B → B.1), 390 dark/light | [compare-home-390x844.jpg](../gallery/phase-b.1/compare-home-390x844.jpg) |
| Three-way Active comparison, 390 dark/light | [compare-active-390x844.jpg](../gallery/phase-b.1/compare-active-390x844.jpg) |
| Three-way Progress comparison, 390 dark/light | [compare-progress-390x844.jpg](../gallery/phase-b.1/compare-progress-390x844.jpg) |
| Three-way Plans comparison, 390 dark/light | [compare-plans-390x844.jpg](../gallery/phase-b.1/compare-plans-390x844.jpg) |
| Same four comparisons at 412×915 | [home](../gallery/phase-b.1/compare-home-412x915.jpg) · [active](../gallery/phase-b.1/compare-active-412x915.jpg) · [progress](../gallery/phase-b.1/compare-progress-412x915.jpg) · [plans](../gallery/phase-b.1/compare-plans-412x915.jpg) |
| All 27 prototype screens (5 core + 22 extended incl. 4 new) | [b1-27-screens.jpg](../gallery/phase-b.1/b1-27-screens.jpg) |
| 12 named accent colour gallery | [colour-gallery.jpg](../gallery/phase-b.1/colour-gallery.jpg) |
| Extreme custom colours × light/dark/AMOLED | [custom-extremes.jpg](../gallery/phase-b.1/custom-extremes.jpg) |
| 9 original app icons | [icon-gallery.jpg](../gallery/phase-b.1/icon-gallery.jpg) |
| Seasonal before/after + festive/light/no-override | [seasonal-gallery.jpg](../gallery/phase-b.1/seasonal-gallery.jpg) |
| Logger 320×568, simulated keyboard 390×500, scenarios | [logger-gallery.jpg](../gallery/phase-b.1/logger-gallery.jpg) |
| Home athlete states | [home-states.jpg](../gallery/phase-b.1/home-states.jpg) |
| Desktop/tablet | [desktop-tablet.jpg](../gallery/phase-b.1/desktop-tablet.jpg) |

Each comparison sheet contains a 3-column × 2-row grid: dark row and light
row; columns are OpenHybrid 0.39.0 baseline, Phase B accepted B+ Teal, and
Phase B.1 current. Review sheets are scaled JPEGs; the original full-resolution
PNGs and sheets are in the verified external archive and can be regenerated
with the capture scripts.

## Closeout visual refinements reflected in the gallery

- Natural coaching readiness language on Home (synthetic prototype copy).
- Active: all-exercises button/sheet, corrected current-set accent stripe.
- Progress: clearer chart axis typography/contrast, larger point hit targets,
  wrapped pinned-exercise numeric values, less repeated metric copy.
- Program terminology and removal of developer-oriented “all visible” label.
- Personalisation: colour-engine diagnostic footnote removed; darker signature
  teal with white ink in light mode where accessible.
- Icons: stronger variant differentiation; distinct Christmas and Halloween art.
- Seasonal: stronger Festive snow/ornament intensity and enhanced Christmas
  completion treatment; Subtle remains restrained.

## Evidence and size

- Curated manifest: [evidence/manifest.json](evidence/manifest.json) and
  `docs/design/studio-3.0/gallery/manifest.json`.
- Original archive manifest/checksums: external archive
  `ARCHIVE_MANIFEST.json`, `SHA256SUMS.txt`, `verification/shasum-check.txt`,
  `verification/restore-check.txt` (summary in EVIDENCE_REMEDIATION.md).
- Budget check: `node scripts/studio3-evidence-check.mjs` (also in
  `npm run verify`).
- Regenerate locally (writes gitignored exhaustive directories and then the
  curated gallery): `node scripts/studio3-evidence-prepare.mjs`.

## Review notes / known limits

- Baseline 0.39.0 stores the pre-existing production screens; Phase B/B.1 are
  prototypes and production remained untouched on PR #29.
- Simulated keyboard is a viewport/layout class (`is-keyboard-open` at
  390×500), not a real Android IME; physical-device steps are in
  [PHYSICAL_ACCEPTANCE.md](PHYSICAL_ACCEPTANCE.md).
