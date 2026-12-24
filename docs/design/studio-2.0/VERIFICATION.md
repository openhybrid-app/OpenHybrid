# Studio 2.0 — verification record

Candidate: `opencode/studio-2.0` (private draft, stacked on Phase 4B draft
branch), package **0.38.2**, Android versionCode **1658**, schema **v23**.
Baseline 4B candidate (PR #25): **0.38.1 / 1657**, schema v23.
All commands were run from the Studio 2.0 worktree with locked dependencies and
real local Chromium; no real athlete data was used.

## 1. Command results

| Command | Result | Artifact |
|---|---|---|
| `npm run build-id:gen` + `npm run precache:gen` | Regenerated internal build id and `sw.js` precache/cache hash (includes `./css/studio-2.css`) | `js/build-info.js`, `sw.js` |
| `npm run verify` | **PASS** — privacy:check (clean since remediation), typecheck, version:check, build-id:check, precache:check, workflow:check, theme:guard (1,309 legacy literals, none above ceiling), **4,556/4,556** Node tests, smoke OK | `evidence/verify-final.txt` |
| `npm run browser:verify` (via `preflight`, pre-remediation capture) | **90/91 checks passed** in the full 1,919.4s run (concurrency 3, 2 timeout retries). `scripts/backup-import-browser-check.mjs` failed once on a reload-timing race (`Execution context was destroyed` at `readStored` immediately after clicking Restore previous import backup); it **passed standalone on the same tree** (`evidence/backup-import-standalone-rerun.txt`). No other browser check failed. | `evidence/preflight-final-full.txt`, `evidence/backup-import-standalone-rerun.txt` |
| `npm run contrast:audit` | **PASS** — 1,562 text runs measured (390px, light, midnight, slate, forest, ember); 0 P0/P1/P2; 0 skipped | `evidence/contrast-audit.txt` |
| `npm run tap:map -- --required` | **61/61 origins reached · 431 controls probed · 126 declared · 2 D3 defects** (exit 1). Both defects are **pre-existing**: baseline 4B targeted runs reproduce the same two (`history/detail share-activity → sheet/unidentified` and `progress/recovery-performance open-analytics → progress/recovery-metrics`). No new route regression was introduced. | `evidence/tap-map.txt`, `evidence/tap-map.json`, `evidence/tap-map-baseline-note.txt` |
| Studio 2.0 gallery (`node scripts/studio-2-capture.mjs --label=after` + baseline `--label=before`) | **PASS** — 67 matched before/after scenes, **0 failures** after (0 before), **0px** page/screen overflow; sub-44px rectangular controls **27 before → 0 after**; 88 anatomy SVG graphic-region hits reported separately | `screenshots/before/`, `screenshots/after/`, manifests |
| Studio 2.0 responsive matrix (`node scripts/studio-2-capture.mjs --matrix --label=after`) | **PASS** — 353 measured records across 29 viewport/zoom entries × 8 surfaces + 5× 200% text scenes; **0 failures**, **0px** max horizontal overflow, **0** sub-44px rectangular targets, 0 page errors; 286 anatomy graphic-region observations tracked separately | `evidence/responsive-matrix-after.json`, `screenshots/after/responsive/` |
| `node scripts/studio-2-resize-check.mjs` | **PASS** — active workout `88.5` input + session/rail preserved across 390/844×390/768/1920/1280; History master-detail in-place swap + narrow/restore; Library master/detail resize; Settings rail page continuity; ephemeral sidebar collapse writes no storage; open sheet survives resize | `evidence/resize-continuity.txt` |
| `npm run perf:baseline` | **PASS** — first paint not render-blocked (online 96ms / offline 108ms, budget 3000ms); DOM bounded as history grows (381 → 74 nodes, 0.19×); renders fully offline (74 nodes active view); legacy launch/offline/update integrity checks pass | `evidence/perf-baseline.txt` |
| `npm run phase3:rehearsal` | **PASS** — production headers/redirects, offline PWA/demo, 0.37.1 upgrade path and planned/routine/empty workouts at 320px/200% (no horizontal overflow/page errors) | `evidence/phase3-rehearsal.txt` |
| `npm run preflight` (pre-remediation capture) | **EXIT 1** overall: `verify` passed (4,550 tests, smoke OK); browser suite 90/91 with the single `backup-import-browser-check` reload-timing failure above (standalone PASS on same tree). No application assertion failure remained. | `evidence/preflight-final-full.txt`, `evidence/backup-import-standalone-rerun.txt` |

## 2. What the verification exercises

### Static / unit guards
- `tests/studio_2_inventory.test.js` (6 tests): every one of the 129 registered
  destinations has exactly one inventory row with matching kind/status/owner
  and a valid disposition + rationale; every static `data-modal-root` (29) has a
  disposition; aliases are `CONSOLIDATED` and the retired orphan is
  `REMOVED WITH JUSTIFICATION`; `css/studio-2.css` is loaded after
  `adaptive.css`, precached, defines the required breakpoints/shell rules and
  reduced-motion; desktop shell/settings rail/master-detail markers are wired;
  static emoji control glyphs are gone and SVG icons added.
- New icons and SVG close/pause/play/share/edit/gear/stop/watch controls keep
  existing accessible labels/aria state. Updated `tests/rest_timer_pause.test.js`
  asserts the play/pause SVG glyph content plus `aria-pressed` and status text
  rather than emoji text.
- Updated `tests/rest_timer_pause.test.js` and `scripts/rest-timer-browser-check.mjs` assert the play/pause SVG glyph plus `aria-pressed`/label/status text rather than emoji text. `scripts/v7-home-train-browser-check.mjs` now asserts the responsive Studio 2.0 navigation rail is left of content and ≥88px wide instead of the legacy fixed 144px rail width (intentional desktop sidebar/tablet rail change); all accessibility, overflow, hierarchy, touch and data assertions remain.
- Full repository suite: **4,556 tests pass** on the clean privacy-remediated head, including the privacy gate, data migration,
  backup/import, mandatory sex gate, effective-day/deload/disposition, plans,
  history, analytics, notification and performance/regression suites.

### Real-browser suite (91 checks)
`npm run browser:verify` runs the complete required inventory in real Chromium:
onboarding/restore, mandatory sex gate, Home/Today, Train/cockpit, logging,
rest timer, finish review, running/GPS, Plans/browse/editor/calendar, Progress
analytics/recovery/history, Exercise Library/detail, Settings/backup/data
safety, presets, hybrid dashboard, responsive/touch/overflow/reflow, tap-map
and accessibility-sensitive checks. Final local run: **90/91** passed in 1,919.4s; `backup-import-browser-check` failed once on a test reload/context race after Restore previous import backup and **passed standalone** on the same tree. The 4B baseline had 91/91 on the earlier candidate; no Studio 2.0 assertion or app failure remained. CI shards will re-run the exact PR head.

### Studio 2.0 gallery and matrix
- Gallery: matched before (clean 4B baseline `4647b2e8`) / after captures of
  **67 scenes** across Home, Train, cockpit draft/active/paused, finish review,
  Progress hub + running/recovery/monthly contexts, Plans home/detail/calendar/
  editor, Library + master-detail, History + master-detail, Settings pages,
  onboarding entry/profile step, sex gate, empty/deload states, light/dark,
  320/390/412/768/1024/1280/1440/1920 and 200% text.
- Manifest records root/screen overflow, small-target list, active overlay,
  shell geometry and page errors for every scene. PNGs were visually inspected;
  the issues found were corrected (week rail width, active cockpit grid scope
  and margins, 44px workout inputs/RPE, History screen width and master-detail
  overflow, 200% active sticky reflow, Settings clipped-panel false positive).
- Matrix: 29 viewport/zoom entries × 8 core surfaces + 5 surfaces at 200% text,
  recording overflow, sub-44px rectangular targets (anatomy SVG graphic regions
  reported separately as `graphicRegionCount`), shell layout, master-detail
  visibility, resize continuity of the active workout weight input and page
  errors. Required viewports include 320×568, 360×800, 390×844, 412×915,
  430×932, 768×1024, 820×1180, 1024×768/1366, 1180×820, 1366×768/1024,
  1280×720, 1440×900, 1536×864, 1920×1080, 2560×1440, 3440×1440, intermediate
  widths and 125/150/200% zoom effective viewports.

### Manual visual acceptance
Rendered PNGs (before/after + responsive) were opened and inspected in the
Studio 2.0 work. Major reviewed states: Home dark/light/320/390/412/768/1024/
1280/1440/1920 + 200%, Train landing, active workout 390/1280/1920 + 200% and
light, paused panel, finish review, Progress hub/contexts, Plans home/detail/
calendar/editor, Library master-detail, History master-detail 390/1280/1920
light/dark, Settings mobile/tablet/desktop pages, onboarding entry/profile,
sex gate, empty and deload states. Screenshot evidence and measured differences
are indexed in [`screenshots/README.md`](screenshots/README.md).

## 3. Performance / offline / data safety notes

- New runtime cost is one additive stylesheet and inline SVG icons already
  rendered in existing DOM; no new dependency, network resource or image asset
  was added. `studio-2.css` is precached and cache-hashed via `sw.js`; PWA/
  Android offline launch remains the same app and storage model.
- `perf:baseline` result: PASS — first paint online 96ms / offline 108ms (budget 3000ms), DOM stays bounded as history grows (74 active nodes), full offline render, legacy launch/update integrity all pass (`evidence/perf-baseline.txt`). Measured on this local machine, not a phone; wall-clock timings are informational, structural assertions are the gate.
- Schema remains v23; no migration/backup format changes; all Studio 2.0
  responsive state (sidebar collapse, master-detail visibility) is DOM/CSS-only
  and writes nothing to `localStorage`/IndexedDB.

## 4. Limitations and human gates

- **Signed Android APK not produced:** no signing keystore/credentials are
  available in the environment (`android/local.properties` has only
  `sdk.dir`). No private APK was built/signed; physical Android/Garmin device
  sensor/permission/alarm/background/lifecycle acceptance was not executed.
  Publication, store listing, signing and deployment remain explicit
  maintainer/owner gates and were not performed.
- **Not merged/deployed/published/tagged:** both Phase 4B PR #25 and the Studio
  2.0 draft PR remain draft. No production Cloudflare deploy, GitHub release,
  Play Store upload or Phase 4C work occurred.
- **Browser coverage:** real Chromium/Playwright was used for all automated
  browser checks; Firefox/WebKit and physical mobile/tablet hardware were not
  available in this environment (GL/WebKit/font differences are device-
  dependent). Android WebView/system-font parity remains part of device
  acceptance.
- **Anatomy SVG regions:** individual anatomical shapes are smaller than
  44×44px as graphic hit zones and are documented as a supplementary keyboard/
  pointer graphic alongside the ≥44px muscle-region button list, rather than
  claimed as rectangular 44px controls.
- No real athlete data, credentials, private paths or signing keys were
  committed; screenshots use the fictional synthetic fixture.

## 5. Privacy remediation (2026-12-24)

The Studio candidate was rebuilt from the clean 4B baseline `4647b2e8`; added
commits use the project identity `OpenHybrid <noreply@openhybrid.app>`. The
rewritten branch contains no personal home paths, temporary worktree paths,
personal usernames, personal email addresses, workspace references, credentials
or signing material.

- `scripts/studio-2-capture.mjs` no longer serializes local checkout roots into
  manifests or the responsive matrix; `scripts/studio-2-gallery-readme.mjs`
  uses `$OPENHYBRID_BASELINE` instead of a hard-coded local path.
- `scripts/vendor-fit.mjs` runs esbuild from the repository root with symlinks
  preserved, so generated bundle comments contain no local workspace path. The
  vendored bundle was regenerated and build-id/precache hashes updated.
- Captured logs in `evidence/` had checkout/temp path prefixes normalized to
  `<repo>` / `<var-folder-path>`; results were not changed, and the clean-head
  verification log is refreshed.
- `npm run privacy:check` is part of `npm run verify`; `.github/workflows/verify.yml`
  adds an always-on `Privacy audit` job scoped to the exact PR base/head range,
  and `Required verification` fails closed if it does not succeed (including
  docs-only PRs). The generic gate rejects personal absolute paths, personal
  identifiers, workspace references, personal email addresses, credentials/
  signing material, PNG text metadata and unapproved commit identities/messages
  without embedding personal details in the checker.
- Pre-existing public `main` history/author metadata and legacy main-tree
  test/vendor literals require a separate owner-approved main remediation; this
  branch does not rewrite public `main` history.
- The browser, contrast, performance, tap-map and resize evidence files above
  were captured on the pre-remediation Studio tree. Privacy remediation changed
  only generator/evidence metadata, container privacy tests/workflow gates and
  regenerated vendor wrapper labels/hash constants; the full Chromium suite was
  not rerun during this urgent privacy pass and is not claimed for the clean
  head beyond the recorded evidence.
