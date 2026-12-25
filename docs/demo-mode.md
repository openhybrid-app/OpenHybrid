# Interactive public demo — architecture and dataset

**Status:** shipped in 0.36.0 and deployed live in production **0.40.0** (25
December 2026) at <https://openhybrid.app/demo>; verified by 0.40.0 live
deployment checks (canonical redirects, offline/reload, responsive
phone/tablet/desktop, isolated synthetic profile, no external requests or page
errors), the preserved 0.39.0 production acceptance (81 demo isolation
assertions plus 27 release and 60 Phase 3 assertions) and the demo browser check
(which mirrors Cloudflare's `/index.html` → `/` canonicalisation). The demo seeds the **Hybrid** experience
and **Standard** view; visitors can switch all four experiences and
Standard/Focus/Compact views, choose equipment-aware weights from the demo
routine, use adaptive scheduling, three maintained gym environments, ranked
substitutions, fit-to-time previews, quick builder and keep-useful-changes
surfaces, and complete a sample workout inside the isolated namespace.

## Entry points

- **Welcome screen:** `Try demo` sits below `Get started` and above
  `Restore from backup`, linking to the clean URL `/demo`.
- **Shareable URL:** `https://openhybrid.app/demo` (or `/demo/`, which
  normalises to `/demo`).
- **Local preview:** run the app from any static server and serve `index.html`
  for `/demo`, or use `npx wrangler dev`; the `_redirects` rule
  `/demo / 200` rewrites the clean path to the signed shell.

## Storage isolation (non-negotiable)

Demo mode never reads, modifies, merges, clears or exposes a real user's data.

- `js/demo/isolation.js` installs **before** state/database modules evaluate.
- `localStorage` and `sessionStorage` are namespaced as
  `ohdemo:<tab-namespace>:<key>` through both a `Storage.prototype` shim and
  window-level storage views. The views map named property access, `Object.keys`,
  `Object.entries`, `in`, `length`, `key()` and deletion to the demo prefix only:
  real keys cannot be read, enumerated, overwritten or deleted from `/demo`.
- The namespace is kept in `sessionStorage` (`openhybrid_demo_namespace_v1`),
  so reload/Back/Forward preserve one tab's demo session while a new tab gets a
  fresh isolated demo; another open tab can keep the real profile.
- IndexedDB databases are namespaced by the same prefix through
  `demoDatabaseName()` in `js/db.js` and `js/state/split-storage.js`; the demo
  `indexedDB` view also namespaces raw `open`/`deleteDatabase` calls and hides
  real database names from `databases()`. Routes, photos, sensor streams and
  split-storage slices all live in demo-only DBs. Database deletion is restricted
  to namespaced `ohdemo:` databases.
- If namespacing cannot be installed, `/demo` fails closed with a blocking
  message, writes no demo state and never boots the real app.
- Reset seals demo writes, clears only the active demo prefix keys and demo DBs,
  then reloads to regenerate the sample athlete. Exit and Get started seal and
  clear only the exited tab's namespace before navigating to `/`, so an unload
  flush cannot recreate demo keys or consume real localStorage quota.
- Namespaces abandoned by closed/crashed tabs carry a last-seen marker and are
  reclaimed after 24 hours on the next demo boot; fresh namespaces, active demo
  tabs and all real storage are preserved.
- Back/Forward cache restores unseal a namespace with data or reload cleanly
  when the exited namespace was cleared.

## Dataset

`js/demo/dataset.js` deterministically generates a fictional athlete
(`Maya Chen`) relative to the visitor's local today:

- 16-week Hybrid Build plan (current week 13), 12 completed weeks, 3 archived
  weeks from a paused foundation program, completed/open/planned days,
  deload weeks, warm-up and working sets, RIR/RPE, occasional missed reps and
  hard sets, substitutions/routines, equipment profile, preferences,
  bodyweight, measurements, wellness check-ins, simulated Health Connect
  readings (labelled `Demo sample · simulated Health Connect`), history and
  milestones derived by the existing engines.
- 30 synthetic GPS routes and run sessions with splits/heart-rate data.
- The seeded Settings → Modules experience preset starts on **Hybrid** (Running/Health/Recovery on, optional Fasting hidden) and workout view is **Standard**; visitors can try Strength/Running/Custom and Focus/Compact inside the same isolated demo namespace.
- Three maintained synthetic training environments (`Demo community gym`, `Home garage`, `Hotel gym`) with equipment, setup notes, increments and preferred substitutions, plus schedule preferences and substitution preferences.
- Two generated synthetic progress-image blobs in the demo IndexedDB.
- No real identity, measurements, training history, GPS location or health
  data is read or copied; all dates roll forward with the local date.
- Seed data is written once per demo namespace and regenerated after Reset or on
  a later day. Generation code is lazy-loaded only on `/demo`, so it does not
  enter normal startup.

## Side-effect prevention

- Native bridges (`HybridStateMirrorBridge`, Garmin, Health Connect, GPS,
  notifications, automatic/remote backup, file export) are hidden in demo mode.
- Geolocation, notification prompts, wake lock and vibration are denied/no-op.
- Cross-origin and non-GET `fetch` requests reject in demo mode.
- UI actions for backups/exports/imports, data reset, connected services, live
  GPS and device photo selection are blocked with an actionable message; core
  settings, profile preferences, logging, programs, routines, analytics and
  history remain fully interactive.
- The persistent `Demo mode` indicator reserves a top strip (no overlap at
  320px/desktop/200%) and opens a Studio sheet explaining the sample data with
  Reset demo, Exit demo and Get started; Escape closes the sheet, clears the
  backdrop and restores focus to the chip.

## Verification

- `tests/demo_mode.test.js` — dataset determinism, date-relative history,
  catalogue resolution, validation/migration and route/GPS bounds.
- `scripts/demo-mode-browser-check.mjs` — real Chromium isolation with a
  populated real profile open in another tab: named-property/enumeration and
  IndexedDB isolation, reload/reset/exit/Get started/Back/Forward, Escape and
  focus return, preference changes (experience preset + workout view) across
  refresh/reset, 320px layout overlap/overflow, orphan reclamation, fail-closed
  initialisation, logging and finishing a demo workout, blocked
  services/network, offline service-worker boot, a real service-worker update
  with updated cache and unchanged real storage, and fresh-tab namespaces.
- `tests/web_root_allowlist.test.js` — staged demo assets, `_headers` CSP and
  `_redirects` demo rewrite.
- `sw.js` serves the cached shell for offline `/demo` navigations.

## Known limitations

- Progress photo imagery is synthetic and intentionally abstract.
- Demo data is per browser tab and temporary; it is never uploaded or backed up.
- Native Android demo support is the same browser implementation inside the
  WebView; native connected-service and GPS features stay disabled.
- Public deployment and README/organisation-profile publication were completed
  for 0.38.0, updated for 0.39.0 and updated for 0.40.0; the owner disabled
  Cloudflare Web Analytics automatic injection and production `/` and `/demo`
  responses checked on 25 December 2026 contain no beacon reference (strict
  CSP remains `script-src 'self'`). The 0.40.0 demo inherits the Studio 3.0
  responsive shell, appearance defaults and flat token styling while preserving
  per-tab isolation and keeping native integrations disabled or simulated.
