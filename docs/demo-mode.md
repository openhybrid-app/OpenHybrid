# Interactive public demo — architecture and dataset

**Status:** implemented for Phase 1 (0.36.0 candidate); not deployed publicly
until owner approval.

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
- `localStorage` and `sessionStorage` are shimmed on `Storage.prototype` and
  namespaced as `ohdemo:<tab-namespace>:<key>`. Real keys stay invisible to the
  demo and the shim only enumerates/clears its own prefix.
- The namespace is kept in `sessionStorage` (`openhybrid_demo_namespace_v1`),
  so reload/Back/Forward preserve one tab's demo session while a new tab gets a
  fresh isolated demo; another open tab can keep the real profile.
- IndexedDB databases are namespaced by the same prefix through
  `demoDatabaseName()` in `js/db.js` and `js/state/split-storage.js`. Routes,
  photos, sensor streams and split-storage slices all live in demo-only DBs.
- If namespacing cannot be installed, `/demo` fails closed with a blocking
  message and never boots the real app.
- Reset clears only the active demo prefix keys and demo DBs, then reloads to
  regenerate the sample athlete. Exit and Get started navigate to `/`, where
  the real profile or normal Welcome/onboarding renders.

## Dataset

`js/demo/dataset.js` deterministically generates a fictional athlete
(`Maya Chen`) relative to the visitor's local today:

- 16-week Hybrid Build plan (current week 13), 12 completed weeks, 3 archived
  weeks from a paused foundation programme, completed/open/planned days,
  deload weeks, warm-up and working sets, RIR/RPE, occasional missed reps and
  hard sets, substitutions/routines, equipment profile, preferences,
  bodyweight, measurements, wellness check-ins, simulated Health Connect
  readings (labelled `Demo sample · simulated Health Connect`), history and
  milestones derived by the existing engines.
- 30 synthetic GPS routes and run sessions with splits/heart-rate data.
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
  settings, profile preferences, logging, programmes, routines, analytics and
  history remain fully interactive.
- The persistent `Demo mode` indicator opens a Studio sheet explaining the
  sample data with Reset demo, Exit demo and Get started.

## Verification

- `tests/demo_mode.test.js` — dataset determinism, date-relative history,
  catalogue resolution, validation/migration and route/GPS bounds.
- `scripts/demo-mode-browser-check.mjs` — real Chromium isolation with a
  populated real profile open in another tab, reload/reset/exit/Get started,
  logging and finishing a demo workout, blocked services/network, offline
  service-worker boot and fresh-tab namespace isolation.
- `tests/web_root_allowlist.test.js` — staged demo assets, `_headers` CSP and
  `_redirects` demo rewrite.
- `sw.js` serves the cached shell for offline `/demo` navigations.

## Known limitations

- Progress photo imagery is synthetic and intentionally abstract.
- Demo data is per browser tab and temporary; it is never uploaded or backed up.
- Native Android demo support is the same browser implementation inside the
  WebView; native connected-service and GPS features stay disabled.
- Public deployment and README/organisation-profile publication remain owner
  approval gates.
