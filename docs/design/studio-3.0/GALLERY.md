# Studio 3.0 — curated visual review gallery

This is the committed visual review gallery for the entire Studio 3.0 initiative
(Phase A, Phase B and Phase B.1). It is intentionally curated and optimised to
remain inside the **10 MiB combined committed visual-evidence budget**.

- **Committed gallery:** `docs/design/studio-3.0/gallery/` — 24 optimised JPEG
  review sheets, **8.02 MiB** total (see `gallery/manifest.json`).
- **Exhaustive captures (not in Git):** the original complete Phase A, B and
  B.1 screenshot sets, HTML sheets, manifests and logs were preserved in a
  secure archive outside the repository before removal, verified by SHA-256
  checksums and a restore test. See
  [EVIDENCE_REMEDIATION.md](phase-b.1/EVIDENCE_REMEDIATION.md) and
  [phase-b.1/GALLERY.md](phase-b.1/GALLERY.md).
- **Clean checkout:** run
  `node scripts/studio3-capture.mjs` (Phase A baseline/concepts/contact sheets)
  or `node scripts/studio3-evidence-prepare.mjs` for local regeneration. The
  capture paths are gitignored; `node scripts/studio3-verify.mjs` regenerates
  missing Phase A baseline evidence automatically before checking.
- **Reproducible scripts:** `scripts/studio3-capture.mjs`,
  `scripts/studio3p-capture.mjs`, `scripts/studio3p1-capture.mjs`,
  `scripts/studio3-gallery.mjs`, `scripts/studio3-evidence-check.mjs`.
- **Checks:** `node scripts/studio3-evidence-check.mjs` enforces the 10 MiB
  budget, generated-path exclusion, gallery manifest integrity and local
  markdown link resolution (`npm run studio3:evidence:check`, also in
  `npm run verify`).

## Phase A — 0.39.0 baseline and concepts A/B/C

| Review sheet | Viewport / theme |
|---|---|
| [All screens dark 390](gallery/phase-a/all-screens-dark-390x844.jpg) | 390 × 844 dark |
| [All screens light 390](gallery/phase-a/all-screens-light-390x844.jpg) | 390 × 844 light |
| [All screens dark 1440](gallery/phase-a/all-screens-dark-1440x900.jpg) | 1440 × 900 dark |
| [All screens light 1440](gallery/phase-a/all-screens-light-1440x900.jpg) | 1440 × 900 light |

Original Phase A figures: 70 baseline captures, 150 concept captures, 18
contact sheets + workbench captures; verification log retained at
[evidence/studio3-verify.txt](evidence/studio3-verify.txt).

## Phase B — consolidated OpenHybrid Performance (B+)

| Review sheet | Scope |
|---|---|
| [Phase B concept comparison dark 390](gallery/phase-b/compare-dark-390x844.jpg) | 0.39.0 → concepts → B+ dark |
| [Phase B concept comparison light 390](gallery/phase-b/compare-light-390x844.jpg) | 0.39.0 → concepts → B+ light |
| [Phase B extended screens dark](gallery/phase-b/extended-teal-dark.jpg) | B+ Teal extended dark |
| [Phase B extended screens light](gallery/phase-b/extended-teal-light.jpg) | B+ Teal extended light |

Phase B documentation remains at [phase-b/DELIVERY_REPORT.md](phase-b/DELIVERY_REPORT.md),
[phase-b/GALLERY.md](phase-b/GALLERY.md) and
[phase-b/PARITY_AUDIT.md](phase-b/PARITY_AUDIT.md). The verification log is
retained at [phase-b/evidence/studio3p-verify.txt](phase-b/evidence/studio3p-verify.txt).

## Phase B.1 — refinement, personalisation and seasonal preview

Owner index: [phase-b.1/GALLERY.md](phase-b.1/GALLERY.md). It links the 16
curated B.1 sheets in `gallery/phase-b.1/` (3-way comparisons at 390/412,
27-screen overview, accent/custom-colour gallery, icon gallery, seasonal
before/after, logger 320/keyboard, Home states, desktop/tablet).

## Historical Phase A archive

Phase A delivery report: [DELIVERY_REPORT.md](DELIVERY_REPORT.md). Research:
[RESEARCH.md](RESEARCH.md). Design fundamentals: [CONCEPTS.md](CONCEPTS.md).
The former exhaustive screenshot matrices are preserved in the external
archive and regenerable with `node scripts/studio3-capture.mjs`; they are no
longer linked from the committed tree.
