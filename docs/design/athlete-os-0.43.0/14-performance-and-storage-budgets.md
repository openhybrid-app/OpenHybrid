# 14 — Performance and storage budgets

*Status: proposed budgets. Existing measured baselines are cited from the
repository; new budgets are targets to measure in each implementation milestone
on the same machine baseline, not claims of current performance.*

## 1. Existing measured baselines and guards

From `scripts/performance-baseline.mjs` and release evidence on the 0.42.x
baseline:

- **First contentful paint** is not render-blocked; asserted budget **3,000 ms**
  against a measured baseline around **280 ms** (the historical defect signature
  was 12.6 s from an offline-blocking remote font; remote fonts are gone).
- **DOM growth bound:** heavy/light active-view node ratio budget **1.35**,
  measured around **1.03** — years of training history must not render more
  nodes than one week.
- Offline launch/reload and installed-PWA/legacy shortcut boot with a real
  controlling service worker are asserted.
- **Precache/module graph** is generated and verified (`precache:check`); 0.42.1
  incremental feature work increased the precache modestly with every chunk
  allowlisted. No docs/design prototypes are included.
- **Existing browser inventory** 104 real-Chromium checks with bounded timeout/
  retry; Node suite ~5,000 tests; static/Android/security CI.
- Existing data-size guards: `MAX_IMPORT_BYTES` 60 MB JSON import,
  `ENCRYPTED_LIMITS` up to 4 GB streaming backup, photo capture downsizes to
  1200 px edge (~150–250 KB/photo), Fit limits `FIT_LIMITS`, localStorage
  split-storage for archived weeks/recordings avoids the ~5 MB quota.

## 2. Proposed runtime budgets

| Area | Budget (proposed) | Rationale / measurement method |
| --- | --- | --- |
| Runtime dependencies | **Zero new PWA runtime dependencies**; no bundler/framework in runtime | Preserve architecture and CSP/offline simplicity |
| Precache size growth | No more than **+10% gzip/bytes** total shell precache over the 0.42.1 verified baseline for the entire 0.43.0 programme; per milestone cap +4% unless approved | Hand-authored JS/CSS only; food data packs/background media/docs/prototypes never in precache; measure asset sizes in CI/release diff and record |
| Initial shell route switch | Existing PWA no full navigation; destination switch visible feedback in **≤100 ms** on reference machine, first meaningful content **≤150 ms** for cached local data | Prototype/checks measure wall clock on same machine; no artificial spinner when local data is available (existing design rule) |
| Today/Home model | Warm model render for standard 1-year fixture **≤100 ms**; 5-year fixture **≤200 ms** on reference machine; DOM ratio ≤1.35 existing | Benchmark scripts; cache by managed revision token (`js/dashboard/cache-keys.js` pattern); lazy inactive views |
| Analytics range/chart | 1Y/All over 5 years aggregate **≤250 ms** warm; charts ≤400 rendered points with aggregation/gap semantics; DOM nodes bounded constant with history length | Add performance fixture tests; virtualize tables/history/library lists (e.g. render ≤100 rows/page, cap DOM) |
| Nutrition diary/search | Day diary render ≤80 ms; local search over ≤20k foods (browsed/cached) ≤100 ms with indexed/normalised search; recipe totals ≤10 ms; write/dedupe quick input <50 ms frame | Pure model benchmarks; no scan of entire history for day view; range indexes by date |
| Sync (optional, server present) | Incremental push/pull typical batch ≤ **2 s** on LAN; batch limits (≤500 ops / ≤1–2 MB JSON); UI never blocks on sync; no polling tighter than **60 s** foreground when idle, exponential backoff on failure; Android background optional ≥15 min (WorkManager) respecting battery/network | Integration timing on local Docker; queue background; no battery drain checks; sync shouldn’t run during active set input/rest focus beyond silent enqueue |
| Photo/background processing | Decode/re-encode off main UI thread where supported; typical 12 MP photo processed ≤1.5 s; save/cancel not block typing; memory release after save | Playwright/Android emulator timing + manual device; reject too-large/decode failures gracefully |
| Server container | Idle RSS **≤150 MB** (target) with 512 MB container limit; CPU idle ~0; image size target **≤250 MB** compressed without data; 1 vCPU handles single-athlete sync/HTTP/UI comfortably; healthcheck ≤30 s | Measure in CI/compose on amd64+arm64; document minimum Debian/Raspberry Pi 4 experience; no claimed benchmark until measured |
| Backup/restore (server) | Daily incremental/snapshot typical <30 s for a multi-year single-athlete profile (~hundreds of MB blobs) on home hardware; backup does not block sync/logging > a few seconds; restore test documented/measured | M3 benchmarks with synthetic large profile; report data not assert on slow hardware |
| Android memory/battery | No new always-on foreground service for sync; existing GPS/rest services unchanged; no background polling loop in JS; WorkManager optional sync respects battery/network; image/barcode operations scoped; app cold start unchanged or improved | Android profiler/emulator + physical device checklist; existing notification/return/workout continuity tests |

## 3. Local storage budgets

| Data | Budget / design |
| --- | --- |
| `appState` compact localStorage | Keep under safe fraction of ~5 MB quota; existing split-storage moves archived weeks + recordings out. New roots: keep current-year/recent nutrition entries in state only if measured under cap; move older diary years/above threshold (e.g. 5,000 entries or per-year boundary) to tokenised split-storage slice to prevent quota failure. Estimate: one diary entry snapshot ~250–400 bytes JSON → 3,650 entries/year ~1.0–1.5 MB/year; multiple years would blow quota if not sliced. Coaching decisions bounded (~1 KB per decision, prune/limit history log e.g. 2,000; active decisions small). Settings/presets tiny (<50 KB). |
| IndexedDB `HybridTrainingDB` | Existing routes/photos/streams budgets preserved; **M1 implementation uses a separate demo-namespaced database `HybridAppearanceDB` store `backgrounds`** (no v5→v6 bump): max **3 stored background images**, accepted input cap **12 MiB/image**, re-encoded output cap **2.5 MiB/image** and **1920 px** longest edge (total stored cap ≤7.5 MiB); target processed image tens-hundreds of KB; rejects huge/SVG inputs; quotas fail honestly with prior data intact; blobs removed on delete/reset; never store images/streams in localStorage. |
| Food data packs | Not in precache; optional local IndexedDB pack with metadata (source, release, licence, bytes, hash). Target compact pack ≤ **3–5 MB compressed** for AFCD (~1,588 foods) after legal review; larger OFF/USDA packs explicit user download with size shown; no unbounded cache (recent/favourites bounded ~30/50; search results not persisted unbounded; OFF cache bounded LRU with fetch date/size). |
| Backups/exports | Full JSON backup still subject to `MAX_IMPORT_BYTES` 60 MB guard; if nutrition/photo opt-in pushes over limit, show honest file-size error and point to encrypted/streaming backup or category selection; do not silently raise limit without owner approval. Encrypted streaming backup retains 4 GB limits. Server profile export respects same portable format. |
| Server SQLite/blobs | Single-athlete 5-year training + nutrition synthetic estimate: SQLite DB tens to low hundreds MB with full history indexes/conflicts/tombstones; blobs dominate (routes/photos/streams); content-addressed dedupe; document disk estimate; backups retain 7d/4w/3m causing multiple× blob copies if not hard-linked/deduped — use efficient retention (incremental/hardlink or snapshot-aware dedupe) and document disk budget (e.g. backup target ≥3× live data depending retention) |
| Memory | Keep list DOM bounded; lazy-load library chunks/exercise catalogue existing patterns; release object URLs/canvas bitmaps; server streaming blobs/chunked JSON, not load all blobs in memory |

## 4. Server capacity / large dataset estimates (to validate in M3)

- 5-year hybrid athlete: strength ~5 sessions/week × 20 sets × ~80 bytes/set
  ≈ 2–3 MB raw; running/FIT streams/blobs tens to hundreds MB; nutrition
  ~2,500–4,000 days × entries ~1–2 MB/year raw JSON, SQLite compact ~<100 MB;
  photos/routes/blobs dominate storage. Sync initial push/pull should page and
  stream; blob uploads resume. Document measured `numbers` after implementing
  synthetic 5-year fixture in M3, not before.
- Server backups: use SQLite online backup + content-addressed blob references
  so unchanged blobs need not duplicate; if filesystem supports hard links/
  reflinks use them, otherwise snapshot manifest references immutable blobs;
  retention deletes only unreferenced blobs. Integrity verify checks referenced
  blobs + DB.

## 5. Performance test plan (per milestone)

| Milestone | Tests/measurements |
| --- | --- |
| M1 (measured) | `perf:baseline` PASS (first paint online 108 ms / offline 96 ms, DOM 393→79 nodes, offline render 79 nodes); synthetic 2400×1200 JPEG 135,017 B → 1920×960 76,491 B in 48 ms, JS heap ~41 MB; 18-capture production gallery across dark/light/320/390/1440/200%/empty+experienced; precache grew with only hand-authored JS/CSS modules (`js/appearance/backgrounds.js`, `js/studio3/backgrounds-page.js`); M1 browser check 79 assertions + 320/200% reflow. |
| M2 | Desktop render timing for 1y/5y dashboard/calendar/history/library; DOM node counts; keyboard interaction latency; `perf:baseline`; responsive 320–2560 screenshots/geometry; no additional runtime dependency |
| M4 | Pure nutrition model/recipe/target benchmarks; diary day render + 5-year switching; search over bundled/cache set; large diary split-storage boot/write/recovery performance; memory after image-free diary; no nutrition data in shell precache |
| M5 | Rule engine evaluation time across all rules on 5-year fixture; recommendation determinism/caching; weekly review render; no blocking of Today/workout |
| M3 | Local Docker server integration performance/load: health latency, auth rate limits, sync push/pull incremental & initial 5-year profile, conflict resolution, blob resume, backup/restore duration/integrity, retention disk usage, container RSS/image size; client sync queue persistence/retry/reconnect; battery/network no busy polling; Android background constraints |
| M6 | Full regression/perf baseline, memory/battery/Android emulator/physical device checks; large multi-year dataset end-to-end; offline/app lifecycle; report measured numbers and known limits |

## 6. Storage/perf failure behaviour

- Quota/storage errors on background photo, nutrition write or backup must
  report the real failure inline, preserve the previous data, never claim saved,
  and offer recovery/retry/cleanup (existing photo library pattern).
- Sync storage pressure (local queue/blob staging) must evict only completed/
  confirmed items, never unsent pending operations; warn and pause new blob
  downloads when quota low.
- Server disk full/backup failure is visible in health/status without crashing
  live sync; refuse writes that cannot be durably committed; never delete source
  data to make room silently.
- Performance regressions on the large fixture are defects to investigate, not
  budgets to loosen without owner approval.
