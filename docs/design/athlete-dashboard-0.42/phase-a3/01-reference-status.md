# Phase A.3 — R0 reference availability and visual evidence status

**Status: BLOCKED / UNVERIFIED.**

## What was requested (R0)

Locate and extract `~/Downloads/OpenHybrid-042-Reference.zip` (or another
owner-supplied location) **outside the repository**, inspect the root reference
`index.html`, `analytics.js`, `analytics.css`, `studio.js`, `studio.css`,
`plate.svg` and all nine Analytics sections, and treat any `previous/` and
`original/` folders as historical context only. The A.1 mockup must never be
substituted for the new reference.

## Recheck performed for A.3 (2026-12-29)

| Location / channel | Result |
|---|---|
| `~/Downloads/OpenHybrid-042-Reference.zip` | **Not present** (`No such file or directory`) |
| `~/Downloads` search for `*042*` / reference-like filenames | Only unrelated media files (`PXL_*.mp4`); no reference archive or extracted reference folder |
| Previous owner-supplied/session locations (upload folder, Desktop, Documents, cloud, temp, worktree) | No `OpenHybrid-042-Reference.zip`, no root reference `index.html` + `analytics.js`/`analytics.css`/`studio.js`/`studio.css`/`plate.svg` set found in earlier A.2/A.3 searches |
| Live URL `https://openhybrid-studio-42-mx.blackbatch2.chatgpt.site/` | Still HTTP 401 (ChatGPT sign-in) in prior checks; no owner-authenticated capture supplied |
| `~/Downloads/OpenHybrid-Athlete-Dashboard.html` | Older 21 KB mockup without the requested reference scripts/assets; **historical only, not used as the A.3 reference** |
| Preserved A.1 material (`docs/design/athlete-dashboard-0.42/previews/`, `reference/owner-mockup.html`) | Used only as historical **before** context in comparison sheets |

## Impact

- Visual parity to the latest A.3 reference direction **cannot be inspected or
  claimed**. The A.3 implementation follows the written review corrections
  (compact contextual Today/Brief/readiness/strip, compact Analytics hierarchy,
  previous-period comparison charts, five-item preferred nav candidate) and
  keeps the preserved A.1/A.2 Studio language.
- No reference asset, screenshot, archive or fabricated parity claim was added
  to the repository.
- `baseline.json` records the blocker as
  `blocked:reference-archive-missing` with status `blocked`, the searched
  locations, the HTTP 401 finding and owner action required.
- Comparison sheets in [`sheets/index.html`](sheets/index.html) include an
  explicit **Reference — BLOCKED** column for every comparison instead of
  substituting an A.1 image.

## Owner action required

Place `OpenHybrid-042-Reference.zip` (or the extracted root reference folder)
at an accessible local path outside the repo, or provide an authenticated
reference capture. Then rerun:

```sh
node scripts/athlete-dashboard-042-a3-capture.mjs
```

and inspect the regenerated comparison sheets before accepting visual parity.
