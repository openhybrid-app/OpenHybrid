# Phase B — limitations, blockers and explicit manual gates

| ID | Area | Status | Detail / next action |
|---|---|---|---|
| R0 | External visual reference | **Blocked** | `OpenHybrid-042-Reference.zip` not available; live preview URL HTTP 401. No reference parity claimed; A.3.1 preview used as directional comparison only. Provide archive/capture to unblock. |
| M1 | Physical Pixel 8 Pro / Android WebView acceptance | **Manual gate** | Chromium tests cover web behaviour; real device safe-area, touch, WebView, offline update and performance acceptance still required. |
| M2 | Signed in-place upgrade from 0.41.1/0.41.2 | **Manual gate** | Requires owner-authorised signing key outside repo and physical/device validation of versionCode 1665 upgrade preserving data. |
| M3 | Live Garmin / Health Connect provider validation | **Manual gate** | Synthetic Garmin/Health Connect fixtures exercised through owners; real account sync, permissions, source priority and revocation remain manual. |
| M4 | Store/public release actions | **Out of scope** | Merge, deploy, tag, GitHub release, Play Store submission, signing identity changes and branch-protection changes require separate explicit approval. |
| L1 | Analytics row-level high-volume tests | **Partial** | Production tests cover goldens, range boundaries, cache invalidation and a 3-year synthetic history; no exhaustive per-capability real-device timing claim. |
| L2 | Device-local layout portability | **By design** | General backups intentionally omit dashboard layout; moving it requires the explicit portable export/import flow with restore layout opt-in. |
| L3 | Existing preview suite | **Historical** | Prototype preview/browser scripts remain in repo as A.1–A.3.1 evidence and are not shipped/precached; production implementation is under `js/dashboard/` and verified by the production browser inventory. |
| L4 | Inventory coverage ≠ functional verification | **Ongoing** | Baseline destination/action/settings/capability counts are preserved; full existing browser suite + new production check + manual gates are the functional evidence boundary. |
| L5 | Provider persistence/latency | **Existing owner boundary** | Dashboard read models consume existing provider data; they add no new sync, cache of real credentials or background network work. |
