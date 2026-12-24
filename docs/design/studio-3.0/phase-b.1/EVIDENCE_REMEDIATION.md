# Studio 3.0 PR #29 — Evidence remediation and archive verification

**Scope:** PR #29 closeout only (prototype branch
`opencode/studio-3.0-phase-a`). This document records the preservation of the
complete original Studio 3.0 visual evidence before removing exhaustive
generated captures from the proposed merge tree. No production runtime file is
changed by this remediation; no history rewrites or force-pushes are used.

## 1. Original tracked evidence (before remediation)

Measured from the tracked tree at reviewed Phase B.1 head
`ebc2a74ca864b6a9284468b7bde24bdbda5a8ce1` (prior to closeout changes):

| Metric | Original value |
|---|---:|
| Tracked files under `docs/design/studio-3.0/` | 1,042 |
| Tracked image files (PNG/JPG) | 953 |
| Tracked total size (all Studio 3.0 files) | 111,114,634 bytes = **105.97 MiB** |
| Tracked image size | 109,979,979 bytes = **104.79 MiB** |
| Phase B.1 exhaustive captures at archive time | 132 PNG screenshots + 16 JPEG sheets ≈ 16.32 MB |

This matched the separate Actions storage audit finding of ≈105.97 MiB of
Studio 3.0 evidence tracked on PR #29.

## 2. Durable archive (outside Git repository, secure location)

Location on the maintainer machine (local, not committed):

`~/Library/Application Support/OpenHybrid/studio3-evidence-archive/phase-b1-ebc2a74c-2026-12-25/`

Directory permissions `700` (owner-only); parent archive directories `700`.
Contents:

- `full/docs/design/studio-3.0/` — complete unmodified copy of the original
  Studio 3.0 tree at archive time (Phase A baseline/concepts/contact sheets,
  Phase B screenshots/sheets/evidence, Phase B.1 screenshots/sheets/manifest,
  design reports, manifests, verification logs, HTML sheets).
- `studio3-evidence-pr29-ebc2a74c.tar.gz` — compressed archive of the full tree
  + manifest + checksums + README (~104 MB compressed).
- `ARCHIVE_MANIFEST.json` — counts, total bytes, per-file relative path, byte
  size and SHA-256 for every archived file.
- `SHA256SUMS.txt` — 1,042 SHA-256 lines for `shasum -a 256 -c`.
- `README.txt` — source commit, archive date, verify and restore commands.
- `verification/shasum-check.txt` — result of verifying copied archive tree.
- `verification/restore-check.txt` — result of extracting the tarball into a
  fresh directory and verifying every checksum.

## 3. Archive verification results

| Check | Result |
|---|---|
| Archive file count vs. manifest | **1,042 / 1,042** files |
| Archive image count | **953** images (matches source) |
| Archive total bytes vs. manifest | **111,114,634 bytes** — exact match |
| SHA-256 check in preserved archive copy | **1,042 OK, 0 failed** |
| Tarball extraction/restore test (fresh directory) | **1,042 files restored** |
| Restored file count/bytes vs. manifest | **1,042 / 111,114,634 — exact match** |
| Restored SHA-256 check | **1,042 OK, 0 failed** |
| Readability | Files and tarball read after chmod `go-rwx`; extraction succeeded |

Restore command (from archive directory):

```bash
mkdir -p /path/to/restore
tar -xzf studio3-evidence-pr29-ebc2a74c.tar.gz -C /path/to/restore
cd /path/to/restore/full && shasum -a 256 -c ../SHA256SUMS.txt
```

(Or copy `full/docs/design/studio-3.0` back to `<repo>/docs/design/studio-3.0`.)
Verification restore-directory copy was removed after checks to avoid duplicate
storage; checksum logs remain in the archive.

## 4. Changes in the proposed merge tree

Removed from Git tracking (original copies remain in the archive and are
reproducible locally):

- `docs/design/studio-3.0/screenshots/` (Phase A baseline/concepts/workbench)
- `docs/design/studio-3.0/contact-sheets/`
- `docs/design/studio-3.0/phase-b/screenshots/`
- `docs/design/studio-3.0/phase-b/contact-sheets/`
- `docs/design/studio-3.0/phase-b.1/screenshots/`
- `docs/design/studio-3.0/phase-b.1/sheets/`
- stale exhaustive manifests for removed captures
  (`contact-sheets/manifest.json`, `screenshots/*/manifest.json`,
  `phase-b/contact-sheets/manifest.json`, `phase-b/evidence/manifest.json`)

Retained in Git:

- **Curated visual review gallery** under
  `docs/design/studio-3.0/gallery/`: **24 optimised JPEG images = 8.02 MiB**
  (`phase-a`: 4, `phase-b`: 4, `phase-b.1`: 16) plus
  `gallery/manifest.json` with source, dimensions, bytes and total.
- All design specifications/reports/roadmaps/register/physical acceptance docs.
- Reproducible capture, verification, register, gallery and evidence-check
  scripts (`scripts/studio3*.mjs`).
- Synthetic fixture/verification logs (`evidence/studio3-verify.txt`,
  `phase-b/evidence/studio3p-verify.txt`, curated
  `phase-b.1/evidence/manifest.json`).
- Gallery links regenerated to point to retained curated images; stale
  exhaustive links removed.

## 5. Automated enforcement

- **Exhaustive paths excluded from Git:** `.gitignore` entries for
  `docs/design/studio-3.0/{screenshots,contact-sheets,phase-b/screenshots,phase-b/contact-sheets,phase-b.1/screenshots,phase-b.1/sheets}/`.
- **Evidence budget/links check:**
  `node scripts/studio3-evidence-check.mjs` (npm script
  `studio3:evidence:check`, included in `npm run verify`):
  - enforces **≤ 10 MiB combined committed Studio 3.0 image evidence**
    (currently **8.02 MiB / 24 images**);
  - fails if any exhaustive generated capture path is tracked;
  - validates gallery manifest integrity (files exist, byte counts match,
    gallery files listed);
  - validates every local markdown link in Studio 3.0 docs and
    `prototype/studio3/README.md` (currently 19 markdown files, 440 links;
    0 broken after remediation).
- **Clean-checkout verification:** `node scripts/studio3-verify.mjs`
  automatically regenerates missing Phase A baseline/concepts/contact sheets via
  `node scripts/studio3-capture.mjs` before checking.
  `node scripts/studio3-evidence-prepare.mjs` regenerates all phases and the
  curated gallery in order (`--phase-a-only` for baseline-only); exhaustive
  output remains gitignored.
- **Capture/gallery reproducibility:** `scripts/studio3-capture.mjs` →
  `scripts/studio3p-capture.mjs` → `scripts/studio3p1-capture.mjs` →
  `scripts/studio3-gallery.mjs` (Canvas-based JPEG optimisation, cross-platform).

## 6. Final tracked evidence measurement (after remediation)

| Metric | Final value |
|---|---:|
| Committed Studio 3.0 image files | 24 |
| Committed Studio 3.0 image bytes | 8,405,747 bytes = **8.02 MiB** |
| Budget limit | **10.00 MiB** (10,485,760 bytes) |
| Exhaustive generated capture files tracked | **0** |
| Broken local markdown links | **0** |
| Original evidence preserved externally + verified | **1,042 files / 105.97 MiB** |
